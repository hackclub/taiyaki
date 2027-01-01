import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { HuddleStatsService } from './huddle-stats.service';
import { SessionSpan, formatDuration, sessionEnd } from './huddle-time';

/** The 5 hour lock-in huddles of January 2–3 2027, in Eastern time. */
export const LOCK_IN_WINDOWS: Array<[Date, Date]> = [
  ['2027-01-02T02:00:00-05:00', '2027-01-02T07:00:00-05:00'],
  ['2027-01-02T13:00:00-05:00', '2027-01-02T18:00:00-05:00'],
  ['2027-01-02T20:00:00-05:00', '2027-01-03T01:00:00-05:00'],
  ['2027-01-03T06:00:00-05:00', '2027-01-03T11:00:00-05:00'],
].map(([from, to]) => [new Date(from), new Date(to)]);

/** #taiyaki-bts */
const REPORT_CHANNEL = 'C0AKYAHUL73';

export interface Report {
  /** Claimed in OneOffPost, so each report goes out once. */
  key: string;
  sendAt: Date;
  /** How many of LOCK_IN_WINDOWS it adds up, from the first. */
  windows: number;
  title: string;
}

export const REPORTS: Report[] = [
  {
    // Saturday's last huddle runs to 1am, so its day ends then.
    key: 'lock-in-weekend-2027-01-02-saturday',
    sendAt: new Date('2027-01-03T01:05:00-05:00'),
    windows: 3,
    title:
      "*lock-in huddle time so far* (saturday's three huddles added together)",
  },
  {
    key: 'lock-in-weekend-2027-01-02-sunday',
    sendAt: new Date('2027-01-03T23:55:00-05:00'),
    windows: 4,
    title:
      '*lock-in weekend huddle time* (all four 5 hour huddles added together)',
  },
];

const REQUIRED_SECONDS = 5 * 60 * 60;
/** Huddles are checked once a minute, so a full 5 hours can read a bit short. */
const GRACE_SECONDS = 2 * 60;
/** People this close are listed too, so nobody is dropped over a few minutes. */
const CLOSE_SECONDS = 15 * 60;

/** Stop trying after this long, so an old report never appears out of nowhere. */
const GIVE_UP_MS = 7 * 24 * 60 * 60_000;

export type WindowSession = SessionSpan & {
  slackUserId: string;
  lockedIn: boolean;
};

export interface WindowTotal {
  slackUserId: string;
  seconds: number;
  lockedSeconds: number;
}

/** Each person's time inside the windows, longest first. */
export function windowTotals(
  sessions: WindowSession[],
  windows: Array<[Date, Date]>,
): WindowTotal[] {
  const totals = new Map<string, WindowTotal>();
  for (const s of sessions) {
    let ms = 0;
    for (const [from, to] of windows) {
      const start = Math.max(s.joinedAt.getTime(), from.getTime());
      const end = Math.min(sessionEnd(s).getTime(), to.getTime());
      ms += Math.max(0, end - start);
    }
    if (!ms) continue;
    const t = totals.get(s.slackUserId) ?? {
      slackUserId: s.slackUserId,
      seconds: 0,
      lockedSeconds: 0,
    };
    t.seconds += ms / 1000;
    if (s.lockedIn) t.lockedSeconds += ms / 1000;
    totals.set(s.slackUserId, t);
  }
  return [...totals.values()].sort((a, b) => b.seconds - a.seconds);
}

export function reportText(title: string, totals: WindowTotal[]): string {
  const line = (t: WindowTotal) =>
    `• <@${t.slackUserId}>: *${formatDuration(t.seconds)}* (${formatDuration(t.lockedSeconds)} locked in)`;
  const enough = REQUIRED_SECONDS - GRACE_SECONDS;
  const made = totals.filter((t) => t.seconds >= enough);
  const close = totals.filter(
    (t) => t.seconds < enough && t.seconds >= REQUIRED_SECONDS - CLOSE_SECONDS,
  );

  const lines = [
    title,
    made.length
      ? `${made.length} ${made.length === 1 ? 'person' : 'people'} did at least 5 hours:`
      : 'nobody did at least 5 hours.',
    ...made.map(line),
  ];
  if (close.length) {
    lines.push('', 'just short (within 15 minutes):', ...close.map(line));
  }
  return lines.join('\n');
}

/**
 * Posts who did 5+ hours across the lock-in huddles to #taiyaki-bts: once at
 * the end of Saturday and once at the end of Sunday. Each OneOffPost row is
 * claimed first, so restarts and overlapping deploys can't post twice.
 */
@Injectable()
export class LockInWeekendService {
  private readonly logger = new Logger(LockInWeekendService.name);

  constructor(
    private prisma: PrismaService,
    private stats: HuddleStatsService,
    private slack: SlackService,
  ) {}

  @Cron('*/5 * * * *')
  async handleCron() {
    await this.sendIfDue(new Date());
  }

  async sendIfDue(now: Date): Promise<void> {
    for (const report of REPORTS) {
      const late = now.getTime() - report.sendAt.getTime();
      if (late >= 0 && late <= GIVE_UP_MS) await this.send(report);
    }
  }

  private async send(report: Report): Promise<void> {
    const windows = LOCK_IN_WINDOWS.slice(0, report.windows);
    const { count } = await this.prisma.oneOffPost.createMany({
      data: [{ key: report.key }],
      skipDuplicates: true,
    });
    if (!count) return;

    try {
      // Every session, locked in or not; the rows carry their lockedIn flag.
      const sessions = (await this.stats.sessions(
        windows[0][0],
        undefined,
        { total: true },
      )) as unknown as WindowSession[];
      const result = await this.slack.postToChannel(
        REPORT_CHANNEL,
        reportText(report.title, windowTotals(sessions, windows)),
      );
      if (!result.success) throw new Error(result.error);
      this.logger.log(`Posted ${report.key}.`);
    } catch (err) {
      // Give the claim back so the next run tries again.
      await this.prisma.oneOffPost.deleteMany({ where: { key: report.key } });
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Couldn't post the lock-in report: ${message}`);
    }
  }
}
