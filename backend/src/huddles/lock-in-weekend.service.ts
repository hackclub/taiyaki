import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { HuddleRoomService } from './huddle-room.service';
import { HuddleStatsService } from './huddle-stats.service';
import {
  SessionSpan,
  formatDuration,
  huddleChannel,
  sessionEnd,
} from './huddle-time';

export type Window = [Date, Date];

/** The 5 hour lock-in huddles of January 2–3 2027, in Eastern time. */
export const LOCK_IN_WINDOWS: Window[] = [
  ['2027-01-02T02:00:00-05:00', '2027-01-02T07:00:00-05:00'],
  ['2027-01-02T13:00:00-05:00', '2027-01-02T18:00:00-05:00'],
  ['2027-01-02T20:00:00-05:00', '2027-01-03T01:00:00-05:00'],
  ['2027-01-03T06:00:00-05:00', '2027-01-03T11:00:00-05:00'],
].map(([from, to]) => [new Date(from), new Date(to)]);

/** #taiyaki-bts */
const REPORT_CHANNEL = 'C0AKYAHUL73';

const NAMES = [
  'saturday 2am–7am',
  'saturday 1pm–6pm',
  'saturday 8pm–1am',
  'sunday 6am–11am',
];

/** Devlogs are due this long after a huddle ends. */
const DEVLOG_MS = 60 * 60_000;

export interface Report {
  /** Claimed in OneOffPost, so each report goes out once. */
  key: string;
  sendAt: Date;
  window: Window;
  title: string;
}

/** One report per huddle, just after its devlog deadline. */
export const REPORTS: Report[] = LOCK_IN_WINDOWS.map((window, i) => ({
  key: `lock-in-huddle-2027-01-02-${i + 1}`,
  sendAt: new Date(window[1].getTime() + DEVLOG_MS + 5 * 60_000),
  window,
  title: `*lock-in huddle ${i + 1}* (${NAMES[i]} ET)`,
}));

const HUDDLE_SECONDS = 5 * 60 * 60;
const CODING_SECONDS = 4 * 60 * 60;
/** Huddles are checked once a minute, so a full 5 hours can read a bit short. */
const GRACE_SECONDS = 2 * 60;

/** Stop trying after this long, so an old report never appears out of nowhere. */
const GIVE_UP_MS = 7 * 24 * 60 * 60_000;

const HACKATIME_URL = 'https://hackatime.hackclub.com';

export type WindowSession = SessionSpan & { slackUserId: string };

export interface Entry {
  slackUserId: string;
  huddleSeconds: number;
  /** Hackatime time on their Taiyaki projects; null if it couldn't be read. */
  codingSeconds: number | null;
  /** Whether they sent a thread reply to the channel in time. */
  devlog: boolean;
}

/**
 * Each person's time in the huddle inside the window. Records can overlap
 * (two copies of the tracker during a deploy), so overlaps count once.
 */
export function windowSeconds(
  sessions: WindowSession[],
  [from, to]: Window,
): Map<string, number> {
  const totals = new Map<string, number>();
  /** How far each person's time has been counted. */
  const counted = new Map<string, number>();
  const byStart = [...sessions].sort(
    (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime(),
  );
  for (const s of byStart) {
    const start = Math.max(
      s.joinedAt.getTime(),
      from.getTime(),
      counted.get(s.slackUserId) ?? 0,
    );
    const end = Math.min(sessionEnd(s).getTime(), to.getTime());
    if (end <= start) continue;
    counted.set(s.slackUserId, end);
    totals.set(
      s.slackUserId,
      (totals.get(s.slackUserId) ?? 0) + (end - start) / 1000,
    );
  }
  return totals;
}

export function reportText(title: string, entries: Entry[]): string {
  const stayed = (e: Entry) =>
    e.huddleSeconds >= HUDDLE_SECONDS - GRACE_SECONDS;
  const coded = (e: Entry) => e.codingSeconds >= CODING_SECONDS;
  const earned = (e: Entry) => stayed(e) && coded(e) && e.devlog;

  const line = (e: Entry) =>
    `• <@${e.slackUserId}>: ${formatDuration(e.huddleSeconds)} in huddle, ` +
    (e.codingSeconds === null
      ? "couldn't check hackatime"
      : `${formatDuration(e.codingSeconds)} on hackatime`) +
    (e.devlog ? ', devlog sent' : ', *no devlog*');

  const sorted = [...entries].sort((a, b) => b.huddleSeconds - a.huddleSeconds);
  const made = sorted.filter(earned);
  // Did the coding or stayed the whole time, but something else is missing.
  const check = sorted.filter((e) => !earned(e) && (coded(e) || stayed(e)));

  const lines = [
    title,
    made.length
      ? `${made.length} ${made.length === 1 ? 'person' : 'people'} did it all (5h in huddle, 4h+ on hackatime, devlog):`
      : 'nobody did all three (5h in huddle, 4h+ on hackatime, devlog).',
    ...made.map(line),
  ];
  if (check.length) {
    lines.push('', 'missing something, worth a check:', ...check.map(line));
  }
  lines.push('', '_one claim per person for the whole weekend_');
  return lines.join('\n');
}

export function fullListText(totals: Map<string, number>, now: Date): string {
  const time = now.toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  });
  return [
    `*lock-in huddle 1 so far, corrected* (saturday 2am–7am ET, as of ${time})`,
    'all time in the huddle since 2am, locked in or not. this replaces the earlier list.',
    '',
    ...[...totals]
      .sort(([, a], [, b]) => b - a)
      .map(([id, seconds]) => `• <@${id}>: ${formatDuration(seconds)}`),
  ].join('\n');
}

/**
 * After each lock-in huddle, posts to #taiyaki-bts who stayed, how much they
 * coded on their Taiyaki projects during it, and whether they sent a devlog.
 * Each OneOffPost row is claimed first, so restarts and overlapping deploys
 * can't post twice.
 */
@Injectable()
export class LockInWeekendService {
  private readonly logger = new Logger(LockInWeekendService.name);

  constructor(
    private prisma: PrismaService,
    private stats: HuddleStatsService,
    private slack: SlackService,
    private room: HuddleRoomService,
  ) {}

  @Cron('*/5 * * * *')
  async handleCron() {
    const now = new Date();
    await this.sendFullList(now);
    await this.sendIfDue(now);
  }

  async sendIfDue(now: Date): Promise<void> {
    for (const report of REPORTS) {
      const late = now.getTime() - report.sendAt.getTime();
      if (late >= 0 && late <= GIVE_UP_MS) {
        await this.postOnce(report.key, async () =>
          reportText(report.title, await this.entries(report.window)),
        );
      }
    }
  }

  /**
   * A one-off during the first huddle: everyone's time in it so far, replacing
   * a list posted by hand that only counted locked-in time.
   */
  async sendFullList(now: Date): Promise<void> {
    const window = LOCK_IN_WINDOWS[0];
    // Not once the huddle's own report is due.
    if (now < window[0] || now >= REPORTS[0].sendAt) return;

    await this.postOnce('lock-in-huddle-2027-01-02-1-full-list', async () =>
      fullListText(
        windowSeconds(await this.sessions(window[0]), window),
        now,
      ),
    );
  }

  private async postOnce(
    key: string,
    text: () => Promise<string>,
  ): Promise<void> {
    const { count } = await this.prisma.oneOffPost.createMany({
      data: [{ key }],
      skipDuplicates: true,
    });
    if (!count) return;

    try {
      const result = await this.slack.postToChannel(
        REPORT_CHANNEL,
        await text(),
      );
      if (!result.success) throw new Error(result.error);
      this.logger.log(`Posted ${key}.`);
    } catch (err) {
      // Give the claim back so the next run tries again.
      await this.prisma.oneOffPost.deleteMany({ where: { key } });
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Couldn't post the lock-in report: ${message}`);
    }
  }

  /** Every session since then, locked in or not. */
  private async sessions(since: Date): Promise<WindowSession[]> {
    return (await this.stats.sessions(since, undefined, {
      total: true,
    })) as unknown as WindowSession[];
  }

  /** Everyone who was in the huddle for long enough to have coded 4 hours. */
  private async entries(window: Window): Promise<Entry[]> {
    const [from, to] = window;
    const sessions = await this.sessions(from);
    const present = [...windowSeconds(sessions, window)].filter(
      ([, seconds]) => seconds >= CODING_SECONDS - GRACE_SECONDS,
    );
    const devlogs = await this.room.broadcasters(
      huddleChannel(),
      from,
      new Date(to.getTime() + DEVLOG_MS),
    );

    const entries: Entry[] = [];
    // One at a time, to stay well within Hackatime's rate limits.
    for (const [slackUserId, huddleSeconds] of present) {
      entries.push({
        slackUserId,
        huddleSeconds,
        codingSeconds: await this.codingSeconds(slackUserId, window),
        devlog: devlogs.has(slackUserId),
      });
    }
    return entries;
  }

  /**
   * Hackatime time inside the window on the projects linked to their Taiyaki
   * projects, with overlaps counted once. Null if it couldn't be read.
   */
  private async codingSeconds(
    slackUserId: string,
    [from, to]: Window,
  ): Promise<number | null> {
    const user = await this.prisma.user.findUnique({
      where: { slackUserId },
      select: {
        hackatimeAccount: true,
        hackatimeAccessToken: true,
        projects: { select: { nowHackatimeProjects: true } },
      },
    });
    if (!user?.hackatimeAccount) return null;
    const names = [
      ...new Set(user.projects.flatMap((p) => p.nowHackatimeProjects)),
    ];
    if (!names.length) return 0;

    const query = new URLSearchParams({
      total_seconds: 'true',
      filter_by_project: names.join(','),
      start_date: from.toISOString(),
      end_date: to.toISOString(),
    });
    // Their own token also works when they've turned public stats off.
    const token = user.hackatimeAccessToken || process.env.HACKATIME_API_KEY;
    try {
      const response = await fetch(
        `${HACKATIME_URL}/api/v1/users/${user.hackatimeAccount}/stats?${query}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) return null;
      const seconds = (await response.json())?.total_seconds;
      return typeof seconds === 'number' ? seconds : null;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Hackatime lookup failed: ${message}`);
      return null;
    }
  }
}
