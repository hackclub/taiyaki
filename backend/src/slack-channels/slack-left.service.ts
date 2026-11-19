import { Injectable } from '@nestjs/common';
import { SlackService } from '../slack/slack.service';
import { airtableFormulaString } from '../airtable/airtable.service';

interface LeftRecord {
  id: string;
  fields: { 'Slack ID'?: string; Channel?: string };
}

/**
 * The Slack Left table in the YSWS - Taiyaki Airtable base: one row per person
 * per Taiyaki channel they've left. Rows are added when Slack reports a leave
 * and cleared when the person rejoins that channel. Channel invites skip
 * channels listed here, so leaving sticks.
 *
 * Off (every method a no-op, nobody counted as having left) when
 * YSWS_AIRTABLE_API_KEY or YSWS_BASE_ID is unset.
 */
@Injectable()
export class SlackLeftService {
  private readonly apiKey = process.env.YSWS_AIRTABLE_API_KEY;
  private readonly baseId = process.env.YSWS_BASE_ID;
  private readonly table = process.env.SLACK_LEFT_TABLE || 'Slack Left';
  // channel id -> "#name". Channel names rarely change; a restart refreshes.
  private readonly channelLabels = new Map<string, string>();

  constructor(private slack: SlackService) {}

  private get enabled(): boolean {
    return !!this.apiKey && !!this.baseId;
  }

  private get url(): string {
    return `https://api.airtable.com/v0/${this.baseId}/${encodeURIComponent(this.table)}`;
  }

  /** How the channel shows in the Channel column, e.g. `#taiyaki-help`. */
  private async channelLabel(channelId: string): Promise<string> {
    const cached = this.channelLabels.get(channelId);
    if (cached) return cached;
    const name = await this.slack.getChannelName(channelId);
    if (!name) return channelId; // don't cache a miss
    const label = `#${name}`;
    this.channelLabels.set(channelId, label);
    return label;
  }

  private async airtable(path: string, init: RequestInit = {}): Promise<any> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${this.url}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          ...init.headers,
        },
      });
      if (res.status === 429 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 30_000));
        continue;
      }
      if (!res.ok) {
        throw new Error(`Airtable ${res.status}: ${await res.text()}`);
      }
      return res.json();
    }
  }

  private async rowsFor(slackUserId: string): Promise<LeftRecord[]> {
    const rows: LeftRecord[] = [];
    let offset: string | undefined;
    do {
      const q = new URLSearchParams({
        filterByFormula: `{Slack ID} = ${airtableFormulaString(slackUserId)}`,
        pageSize: '100',
      });
      if (offset) q.set('offset', offset);
      const data = await this.airtable(`?${q.toString()}`);
      rows.push(...(data.records ?? []));
      offset = data.offset;
    } while (offset);
    return rows;
  }

  /**
   * Everyone who has left one of these channels: Slack ID -> the channel IDs
   * they left, plus the rows themselves for reporting. Reads the whole table
   * (one row per person per channel, so it stays small).
   */
  async allLeft(channelIds: string[]): Promise<{
    byUser: Map<string, Set<string>>;
    rows: { slackId: string; name: string; channel: string; leftAt: string }[];
  }> {
    const byUser = new Map<string, Set<string>>();
    const rows: {
      slackId: string;
      name: string;
      channel: string;
      leftAt: string;
    }[] = [];
    if (!this.enabled) return { byUser, rows };

    // label (#name or id) -> channel id
    const idByLabel = new Map<string, string>();
    for (const id of channelIds) {
      idByLabel.set(id, id);
      idByLabel.set(await this.channelLabel(id), id);
    }

    let offset: string | undefined;
    do {
      const q = new URLSearchParams({ pageSize: '100' });
      if (offset) q.set('offset', offset);
      const data = await this.airtable(`?${q.toString()}`);
      for (const r of data.records ?? []) {
        const slackId: string | undefined = r.fields?.['Slack ID'];
        const label: string | undefined = r.fields?.Channel;
        if (!slackId || !label) continue;
        rows.push({
          slackId,
          name: r.fields?.Name ?? '',
          channel: label,
          leftAt: r.fields?.['Left At'] ?? '',
        });
        const channelId = idByLabel.get(label);
        if (!channelId) continue;
        if (!byUser.has(slackId)) byUser.set(slackId, new Set());
        byUser.get(slackId)!.add(channelId);
      }
      offset = data.offset;
    } while (offset);
    return { byUser, rows };
  }

  /** Taiyaki channel IDs this person has left (and not rejoined). */
  async leftChannelIds(
    slackUserId: string,
    channelIds: string[],
  ): Promise<Set<string>> {
    const left = new Set<string>();
    if (!this.enabled || channelIds.length === 0) return left;

    const rows = await this.rowsFor(slackUserId);
    const labels = new Set(rows.map((r) => r.fields.Channel).filter(Boolean));
    if (labels.size === 0) return left;

    for (const id of channelIds) {
      if (labels.has(id) || labels.has(await this.channelLabel(id))) {
        left.add(id);
      }
    }
    return left;
  }

  async recordLeave(slackUserId: string, channelId: string): Promise<void> {
    if (!this.enabled) return;

    const label = await this.channelLabel(channelId);
    const leftAt = new Date().toISOString();
    const existing = (await this.rowsFor(slackUserId)).find(
      (r) => r.fields.Channel === label || r.fields.Channel === channelId,
    );

    if (existing) {
      await this.airtable(`/${existing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ fields: { 'Left At': leftAt } }),
      });
      return;
    }

    const name = (await this.slack.getSlackUserInfo(slackUserId))?.displayName;
    await this.airtable('', {
      method: 'POST',
      body: JSON.stringify({
        records: [
          {
            fields: {
              'Slack ID': slackUserId,
              Name: name ?? '',
              Channel: label,
              'Left At': leftAt,
            },
          },
        ],
        // lets a new channel name become a Channel option on the fly
        typecast: true,
      }),
    });
  }

  /** They're back in the channel, so it no longer counts as left. */
  async clearLeave(slackUserId: string, channelId: string): Promise<number> {
    if (!this.enabled) return 0;

    const label = await this.channelLabel(channelId);
    const ids = (await this.rowsFor(slackUserId))
      .filter(
        (r) => r.fields.Channel === label || r.fields.Channel === channelId,
      )
      .map((r) => r.id);
    if (ids.length === 0) return 0;

    for (let i = 0; i < ids.length; i += 10) {
      const q = new URLSearchParams(
        ids.slice(i, i + 10).map((id) => ['records[]', id]),
      );
      await this.airtable(`?${q.toString()}`, { method: 'DELETE' });
    }
    return ids.length;
  }
}
