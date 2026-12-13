import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { JamService } from './jam.service';
import { JAM_START, VOTING_END } from './jam-dates';

type Fields = Record<string, unknown>;

/**
 * A one-way copy of the jam's entries, with each entry's vote count, averages
 * and rank, in the YSWS base's jam entries table (`YSWS_JAM_ENTRIES_TABLE_ID`,
 * schema in airtable/SCHEMA.md). Taiyaki's database is the source of truth:
 * Airtable can't enforce one vote per person and its rate limits rule out a
 * write per vote, so this rewrites every row every 10 minutes during the jam
 * instead. Same batching and pacing as AirtableService (10 records a request,
 * at most 4 requests a second). No-op when the table isn't configured.
 */
@Injectable()
export class JamAirtableService {
  private readonly logger = new Logger(JamAirtableService.name);
  private readonly apiKey = process.env.YSWS_AIRTABLE_API_KEY;
  private readonly baseId = process.env.YSWS_BASE_ID;
  private readonly tableId = process.env.YSWS_JAM_ENTRIES_TABLE_ID;
  private running = false;

  // keep syncing for a day after voting ends, to settle the final numbers
  private static readonly SYNC_UNTIL = new Date(
    VOTING_END.getTime() + 24 * 60 * 60 * 1000,
  );

  constructor(
    private prisma: PrismaService,
    private jam: JamService,
  ) {}

  get enabled() {
    return !!(this.apiKey && this.baseId && this.tableId);
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async handleInterval() {
    const now = new Date();
    if (now < JAM_START || now > JamAirtableService.SYNC_UNTIL) return;
    await this.syncAll().catch((err) =>
      this.logger.error('Jam Airtable sync threw:', err),
    );
  }

  /**
   * Writes every entry (withdrawn and hidden ones too, marked by Status, so
   * a row never silently goes stale) to Airtable.
   */
  async syncAll(): Promise<{
    created: number;
    updated: number;
    failed: number;
  }> {
    const counts = { created: 0, updated: 0, failed: 0 };
    if (!this.enabled || this.running) return counts;
    this.running = true;
    try {
      const board = await this.jam.leaderboard();
      const ranked = new Map(board.rows.map((r) => [r.entryId, r]));

      const entries = await this.prisma.jamEntry.findMany({
        orderBy: { entryId: 'asc' },
        select: {
          entryId: true,
          airtableRecId: true,
          createdAt: true,
          withdrawnAt: true,
          userId: true,
          project: {
            select: {
              projectId: true,
              projectTitle: true,
              playableUrl: true,
              repoUrl: true,
            },
          },
          user: {
            select: { slackUserId: true, firstName: true, displayName: true },
          },
          // the rest of the team, if it's a team game
          members: {
            where: { accepted: true },
            orderBy: { acceptedAt: 'asc' },
            select: {
              user: {
                select: {
                  slackUserId: true,
                  firstName: true,
                  displayName: true,
                },
              },
            },
          },
        },
      });
      const author = await this.jam.authors(
        entries.flatMap((e) => [e.user, ...e.members.map((m) => m.user)]),
      );
      const syncedAt = new Date();

      const rows = entries.map((e) => {
        const r = ranked.get(e.entryId);
        const team = [e.user, ...e.members.map((m) => m.user)];
        const fields: Fields = {
          'Entry ID': e.entryId,
          'Project ID': e.project.projectId,
          'Project Title': e.project.projectTitle,
          'Taiyaki User ID': e.userId,
          // a team's names and Slack IDs, comma-separated, first entrant first
          Author: team.map((u) => author(u).displayName ?? '').join(', '),
          'Slack ID': team.map((u) => u.slackUserId ?? '').join(', '),
          'Playable URL': e.project.playableUrl ?? '',
          'Code URL': e.project.repoUrl ?? '',
          Status: e.withdrawnAt ? 'withdrawn' : r ? 'entered' : 'hidden',
          'Entered At': e.createdAt.toISOString(),
          Votes: r?.votes ?? 0,
          // null clears the cell, for entries that drop off the board
          Rank: r?.rank ?? null,
          Score: r?.overall.score ?? null,
          Average: r?.overall.average ?? null,
          'Fun Average': r?.fun.average ?? null,
          'Art Average': r?.art.average ?? null,
          'Theme Average': r?.theme.average ?? null,
          'Last Synced At': syncedAt.toISOString(),
        };
        return { entryId: e.entryId, recId: e.airtableRecId, fields };
      });

      const toUpdate = rows.filter((r) => r.recId);
      const toCreate = rows.filter((r) => !r.recId);

      for (let i = 0; i < toUpdate.length; i += 10) {
        const chunk = toUpdate.slice(i, i + 10);
        const res = await this.request('PATCH', {
          records: chunk.map((r) => ({ id: r.recId, fields: r.fields })),
          typecast: true,
        });
        if (res.ok) {
          counts.updated += chunk.length;
          await this.prisma.jamEntry.updateMany({
            where: { entryId: { in: chunk.map((r) => r.entryId) } },
            data: { airtableSyncedAt: syncedAt },
          });
        } else {
          counts.failed += chunk.length;
          // A record deleted in Airtable fails its whole batch; dropping the
          // pointers lets the next run recreate them rather than fail forever.
          if (res.status === 404 || res.status === 422) {
            await this.prisma.jamEntry.updateMany({
              where: { entryId: { in: chunk.map((r) => r.entryId) } },
              data: { airtableRecId: null },
            });
          }
        }
        await this.pace();
      }

      for (let i = 0; i < toCreate.length; i += 10) {
        const chunk = toCreate.slice(i, i + 10);
        const res = await this.request('POST', {
          records: chunk.map((r) => ({ fields: r.fields })),
          typecast: true,
        });
        if (res.ok) {
          // Airtable returns records in request order
          const created = res.body.records;
          for (let j = 0; j < chunk.length; j++) {
            await this.prisma.jamEntry.updateMany({
              where: { entryId: chunk[j].entryId, airtableRecId: null },
              data: {
                airtableRecId: created[j].id,
                airtableSyncedAt: syncedAt,
              },
            });
          }
          counts.created += chunk.length;
        } else {
          counts.failed += chunk.length;
        }
        await this.pace();
      }

      this.logger.log(
        `Jam Airtable sync: ${counts.created} created, ${counts.updated} updated, ${counts.failed} failed`,
      );
      return counts;
    } finally {
      this.running = false;
    }
  }

  private async request(method: 'POST' | 'PATCH', body: unknown) {
    try {
      const response = await fetch(
        `https://api.airtable.com/v0/${this.baseId}/${this.tableId}`,
        {
          method,
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        const text = await response.text().catch(() => '');
        this.logger.error(
          `Jam Airtable ${method} failed (${response.status}): ${text}`,
        );
        return { ok: false, status: response.status, body: null };
      }
      const json = (await response.json()) as { records: { id: string }[] };
      return { ok: true, status: response.status, body: json };
    } catch (err) {
      this.logger.error(`Jam Airtable ${method} threw:`, err);
      return { ok: false, status: 0, body: null };
    }
  }

  // 5 requests a second is Airtable's base limit; 250ms keeps us at 4
  private pace() {
    return new Promise((resolve) => setTimeout(resolve, 250));
  }
}
