// Shared helpers for huddle time tracking: which channel is tracked, how long a
// session counts for, and bucketing time into Eastern-time days and hours.

/** The one Slack channel whose huddle is tracked. Unset turns tracking off. */
/**
 * Slack users whose huddle time never counts (HUDDLE_IGNORE_USERS,
 * comma-separated). For accounts that act as bots but aren't flagged as bots
 * by Slack, like huddle music bots. Applied when stats are read, so it hides
 * time already recorded too.
 */
export function ignoredHuddleUsers(): string[] {
  return (process.env.HUDDLE_IGNORE_USERS ?? '')
    .split(',')
    .map((id) => id.trim().toUpperCase())
    .filter(Boolean);
}

export function huddleChannel(): string | null {
  return process.env.SLACK_HUDDLE_CHANNEL?.trim() || null;
}

/**
 * A session not seen by a poll for this long is treated as over. Covers the
 * tracker being down (deploys, expired edge credentials): the gap is not
 * counted, and the person gets a fresh session if they are still there.
 */
export const STALE_MS = 3 * 60_000;

/** Days, hours and weekdays are bucketed in Eastern time, like QOTD. */
export const HUDDLE_TZ = 'America/New_York';

export interface SessionSpan {
  joinedAt: Date;
  lastSeenAt: Date;
  leftAt: Date | null;
}

/** When a session stops counting: when they left, else the last poll that saw them. */
export function sessionEnd(s: SessionSpan): Date {
  return s.leftAt ?? s.lastSeenAt;
}

/** Seconds a session counts for, clipped to start at `since` when given. */
export function sessionSeconds(s: SessionSpan, since: Date | null): number {
  const start = since && s.joinedAt < since ? since : s.joinedAt;
  const end = sessionEnd(s);
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
}

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: HUDDLE_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
});

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Eastern-time date key (YYYY-MM-DD), weekday (0 = Monday) and hour (0–23). */
export function easternParts(d: Date): {
  dateKey: string;
  weekday: number;
  hour: number;
} {
  const parts: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(d)) parts[p.type] = p.value;
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS.indexOf(parts.weekday),
    hour: Number(parts.hour) % 24,
  };
}

export interface HuddleBuckets {
  totalSeconds: number;
  /** Seconds per Eastern date key. */
  daily: Map<string, number>;
  /** [weekday 0 = Monday][hour 0–23] seconds. */
  hourOfWeek: number[][];
}

/**
 * Spread sessions over Eastern days and hours. Eastern offsets are whole
 * hours, so stepping on UTC hour boundaries lands on Eastern hour boundaries.
 */
export function bucketSessions(
  sessions: SessionSpan[],
  since: Date | null,
): HuddleBuckets {
  const daily = new Map<string, number>();
  const hourOfWeek: number[][] = Array.from({ length: 7 }, () =>
    new Array<number>(24).fill(0),
  );
  let totalSeconds = 0;

  for (const s of sessions) {
    const end = sessionEnd(s).getTime();
    let cursor = Math.max(s.joinedAt.getTime(), since?.getTime() ?? 0);
    while (cursor < end) {
      const nextHour = (Math.floor(cursor / 3_600_000) + 1) * 3_600_000;
      const segEnd = Math.min(nextHour, end);
      const seconds = (segEnd - cursor) / 1000;
      const { dateKey, weekday, hour } = easternParts(new Date(cursor));
      daily.set(dateKey, (daily.get(dateKey) ?? 0) + seconds);
      if (weekday >= 0) hourOfWeek[weekday][hour] += seconds;
      totalSeconds += seconds;
      cursor = segEnd;
    }
  }

  for (const [k, v] of daily) daily.set(k, Math.round(v));
  for (const row of hourOfWeek) {
    for (let h = 0; h < 24; h++) row[h] = Math.round(row[h]);
  }
  return { totalSeconds: Math.round(totalSeconds), daily, hourOfWeek };
}

/** Every Eastern date key from `fromKey` to `toKey`, inclusive. */
export function dateKeysBetween(fromKey: string, toKey: string): string[] {
  const keys: string[] = [];
  // Noon UTC keeps the calendar date stable while stepping a day at a time.
  const cursor = new Date(`${fromKey}T12:00:00Z`);
  const last = new Date(`${toKey}T12:00:00Z`);
  while (cursor <= last && keys.length < 3700) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

/** "3h 25m", "45m", "0m". */
export function formatDuration(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}
