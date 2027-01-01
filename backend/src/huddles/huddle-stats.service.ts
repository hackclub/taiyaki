import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import {
  STALE_MS,
  SessionSpan,
  bucketSessions,
  dateKeysBetween,
  easternParts,
  huddleChannel,
  ignoredHuddleUsers,
  sessionEnd,
  sessionSeconds,
} from './huddle-time';

interface SessionRow extends SessionSpan {
  id: number;
  slackUserId: string;
}

export interface LeaderboardRow {
  slackUserId: string;
  seconds: number;
  sessions: number;
  lastSeenAt: Date;
}

export interface HuddlePerson {
  slackUserId: string;
  userId: number | null;
  displayName: string | null;
  fullName: string | null;
}

/** `days` → the start of that rolling window; nothing → all time. */
export function sinceFromDays(days?: number | null): Date | null {
  if (!days || days <= 0) return null;
  return new Date(Date.now() - days * 24 * 3_600_000);
}

/**
 * Reads HuddleSession rows into leaderboards and heatmaps. Event-sized data,
 * so sessions are summed in memory rather than with raw SQL.
 */
@Injectable()
export class HuddleStatsService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  /**
   * Sessions that overlap [since, now], optionally for one person. Locked-in
   * time only (what leaderboards count), unless `total` asks for all huddle
   * time, locked in or not.
   */
  async sessions(
    since: Date | null,
    slackUserId?: string,
    { total = false }: { total?: boolean } = {},
  ): Promise<SessionRow[]> {
    return this.prisma.huddleSession.findMany({
      where: {
        AND: [
          { slackUserId: { notIn: ignoredHuddleUsers() } },
          slackUserId ? { slackUserId } : {},
          total ? {} : { lockedIn: true },
        ],
        ...(since
          ? {
              OR: [
                { leftAt: { gte: since } },
                { leftAt: null, lastSeenAt: { gte: since } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        slackUserId: true,
        joinedAt: true,
        lastSeenAt: true,
        leftAt: true,
      },
      orderBy: { joinedAt: 'asc' },
    });
  }

  /** Everyone ranked by time, most first. */
  leaderboard(sessions: SessionRow[], since: Date | null): LeaderboardRow[] {
    const byUser = new Map<string, LeaderboardRow>();
    for (const s of sessions) {
      const row = byUser.get(s.slackUserId) ?? {
        slackUserId: s.slackUserId,
        seconds: 0,
        sessions: 0,
        lastSeenAt: sessionEnd(s),
      };
      row.seconds += sessionSeconds(s, since);
      row.sessions += 1;
      if (sessionEnd(s) > row.lastSeenAt) row.lastSeenAt = sessionEnd(s);
      byUser.set(s.slackUserId, row);
    }
    return [...byUser.values()]
      .filter((r) => r.seconds > 0)
      .sort((a, b) => b.seconds - a.seconds);
  }

  /** Who the tracker currently counts as locked in to the huddle. */
  async live(): Promise<Array<{ slackUserId: string; joinedAt: Date }>> {
    const channelId = huddleChannel();
    if (!channelId) return [];
    return this.prisma.huddleSession.findMany({
      where: {
        channelId,
        lockedIn: true,
        slackUserId: { notIn: ignoredHuddleUsers() },
        leftAt: null,
        lastSeenAt: { gte: new Date(Date.now() - STALE_MS) },
      },
      select: { slackUserId: true, joinedAt: true },
      orderBy: { joinedAt: 'asc' },
    });
  }

  /** Heatmap data: seconds per day (no gaps) and per weekday × hour. */
  heatmaps(sessions: SessionRow[], since: Date | null) {
    const buckets = bucketSessions(sessions, since);
    const today = easternParts(new Date()).dateKey;
    const firstKey = since
      ? easternParts(since).dateKey
      : [...buckets.daily.keys()].sort()[0];
    const daily = firstKey
      ? dateKeysBetween(firstKey, today).map((date) => ({
          date,
          seconds: buckets.daily.get(date) ?? 0,
        }))
      : [];
    return {
      totalSeconds: buckets.totalSeconds,
      daily,
      hourOfWeek: buckets.hourOfWeek,
    };
  }

  /**
   * Names for a set of Slack users. fullName is admin-only; displayName is
   * the Slack display name, looked up from Slack for people with no account.
   */
  async people(slackUserIds: string[]): Promise<Map<string, HuddlePerson>> {
    const ids = [...new Set(slackUserIds)];
    const users = await this.prisma.user.findMany({
      where: { slackUserId: { in: ids } },
      select: {
        userId: true,
        slackUserId: true,
        firstName: true,
        lastName: true,
      },
    });
    const displayNames = await this.slack.getDisplayNames(ids);
    const byId = new Map(users.map((u) => [u.slackUserId, u]));

    const out = new Map<string, HuddlePerson>();
    for (const id of ids) {
      const u = byId.get(id);
      out.set(id, {
        slackUserId: id,
        userId: u?.userId ?? null,
        displayName: displayNames.get(id) ?? null,
        fullName: u ? `${u.firstName} ${u.lastName}`.trim() : null,
      });
    }
    return out;
  }
}
