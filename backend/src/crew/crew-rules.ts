import { randomInt } from 'crypto';

/**
 * Crew rules, kept in code like the ship goal (ship-goal.service.ts): change
 * a date or discount here and redeploy. See docs/crew.md for why they are
 * what they are.
 */

/** Shipped hours each member needs by the tier's date. */
export const CREW_TARGET_HOURS = 75;
export const CREW_MIN_SIZE = 2;
export const CREW_MAX_SIZE = 3;
/** Coding a member needs on a day for the crew flame (UserDailyActivity rows start here). */
export const CREW_FLAME_SECONDS = 30 * 60;
/** A crewmate with no 30-minute day in this many days can be removed by the others. */
export const CREW_IDLE_DAYS = 7;
/** The Fih privately nudges a member after this many days without a 30-minute day. */
export const CREW_NUDGE_AFTER_DAYS = 3;
export const CREW_NAME_MAX_LENGTH = 40;

export type CrewTierKey = 'sprint' | 'steady' | 'anchor';

export interface CrewTier {
  key: CrewTierKey;
  name: string;
  /** Hours off the 75h ticket for every member, once everyone's hours are approved. */
  discountHours: number;
  /** Ships must be submitted by this moment (their hours can be approved later). */
  deadline: Date;
  /** No new crews, joins or queue entries for the tier after this. */
  signupClosesAt: Date;
}

/**
 * The end of a day in New York, where Hack Club is. Every crew date falls in
 * December or January, when New York is on EST (UTC-5).
 */
function endOfDayInNewYork(ymd: string): Date {
  return new Date(`${ymd}T23:59:59.999-05:00`);
}

export const CREW_TIERS: readonly CrewTier[] = [
  {
    key: 'sprint',
    name: 'Sprint',
    discountHours: 10,
    deadline: endOfDayInNewYork('2026-12-20'),
    signupClosesAt: endOfDayInNewYork('2026-12-13'),
  },
  {
    key: 'steady',
    name: 'Steady',
    discountHours: 5,
    deadline: endOfDayInNewYork('2026-12-30'),
    signupClosesAt: endOfDayInNewYork('2026-12-23'),
  },
  {
    key: 'anchor',
    name: 'Anchor',
    discountHours: 3,
    deadline: endOfDayInNewYork('2027-01-10'),
    signupClosesAt: endOfDayInNewYork('2027-01-03'),
  },
];

export function tierByKey(key: string): CrewTier | null {
  return CREW_TIERS.find((t) => t.key === key) ?? null;
}

export function isSignupOpen(tier: CrewTier, now: Date): boolean {
  return now.getTime() <= tier.signupClosesAt.getTime();
}

export function isPastDeadline(tier: CrewTier, now: Date): boolean {
  return now.getTime() > tier.deadline.getTime();
}

/**
 * Where one member stands:
 * - approved: approved hours (on ships made by the date) reach the target
 * - awaiting_review: shipped enough by the date, but some of it is still in review
 * - in_progress: not there yet, and the date hasn't passed
 * - missed: the date passed without enough shipped (or review cut it short)
 */
export type CrewMemberStatus =
  | 'in_progress'
  | 'awaiting_review'
  | 'approved'
  | 'missed';

export function memberStatus(
  hours: { shipped: number; approved: number; pending: boolean },
  pastDeadline: boolean,
): CrewMemberStatus {
  if (hours.approved >= CREW_TARGET_HOURS) return 'approved';
  if (hours.shipped >= CREW_TARGET_HOURS && hours.pending) {
    return 'awaiting_review';
  }
  return pastDeadline ? 'missed' : 'in_progress';
}

/**
 * Where a crew stands:
 * - forming: fewer than 2 members, signup still open
 * - unformed: signup closed before it reached 2; it doesn't count
 * - active: formed, the date hasn't passed
 * - waiting: the date passed, everyone shipped enough, some hours are in review
 * - made_it: everyone's hours are approved, so everyone is owed the discount
 * - missed: someone didn't make it, so nobody gets the discount
 */
export type CrewStatus =
  | 'forming'
  | 'unformed'
  | 'active'
  | 'waiting'
  | 'made_it'
  | 'missed';

export function crewStatus(args: {
  tier: CrewTier;
  formed: boolean;
  now: Date;
  memberStatuses: CrewMemberStatus[];
}): CrewStatus {
  const { tier, formed, now, memberStatuses } = args;
  if (!formed) return isSignupOpen(tier, now) ? 'forming' : 'unformed';
  if (!isPastDeadline(tier, now)) return 'active';
  if (memberStatuses.length === 0) return 'missed';
  if (memberStatuses.every((s) => s === 'approved')) return 'made_it';
  if (memberStatuses.some((s) => s === 'missed')) return 'missed';
  return 'waiting';
}

/** Still running: you can't join another crew while you're in one of these. */
export function isOngoing(status: CrewStatus): boolean {
  return status === 'forming' || status === 'active';
}

// --- the crew flame -------------------------------------------------------

export interface FlameMember {
  /** The member's local date when they joined (YYYY-MM-DD). */
  joinedYmd: string;
  /** Local dates they coded 30 minutes or more. */
  days: Set<string>;
}

/**
 * Whether the flame was lit on a day: everyone in the crew that day coded 30
 * minutes or more, each by their own local date. Someone who joined later
 * isn't needed for the days before.
 */
export function litOn(members: FlameMember[], ymd: string): boolean {
  const needed = members.filter((m) => m.joinedYmd <= ymd);
  return needed.length > 0 && needed.every((m) => m.days.has(ymd));
}

/**
 * Days in a row the flame has been lit, ending today, or yesterday while
 * today isn't lit yet (there's still time). Counts no further back than the
 * day the crew formed.
 */
export function flameStreak(
  members: FlameMember[],
  startYmd: string,
  todayYmd: string,
): number {
  let day = litOn(members, todayYmd) ? todayYmd : addDaysYmd(todayYmd, -1);
  let n = 0;
  while (day >= startYmd && litOn(members, day) && n < 1000) {
    n++;
    day = addDaysYmd(day, -1);
  }
  return n;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + days * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

// --- find me a crew -------------------------------------------------------

export interface QueueCandidate {
  userId: number;
  trackedHours: number;
  /** Minutes east of UTC right now, or null when we don't know their timezone. */
  tzOffsetMinutes: number | null;
  waitingSince: Date;
}

/** Hours apart two people can be and still get matched without relaxing. */
const MATCH_HOURS_APART = 10;
/** Timezones further apart than this make huddles hard. */
const MATCH_MINUTES_APART = 3 * 60;
/** After waiting this long, someone gets matched with whoever is closest. */
const MATCH_RELAX_AFTER_MS = 24 * 60 * 60 * 1000;
/** And everyone does once signup is this close to closing. */
const MATCH_URGENT_BEFORE_CLOSE_MS = 48 * 60 * 60 * 1000;

function tzMinutesApart(a: QueueCandidate, b: QueueCandidate): number {
  if (a.tzOffsetMinutes === null || b.tzOffsetMinutes === null) return 0;
  const diff = Math.abs(a.tzOffsetMinutes - b.tzOffsetMinutes) % 1440;
  return Math.min(diff, 1440 - diff);
}

function goodPair(a: QueueCandidate, b: QueueCandidate): boolean {
  return (
    Math.abs(a.trackedHours - b.trackedHours) <= MATCH_HOURS_APART &&
    tzMinutesApart(a, b) <= MATCH_MINUTES_APART
  );
}

/** Lower is a better match: hours apart, plus an hour for every hour of timezone. */
function distance(a: QueueCandidate, b: QueueCandidate): number {
  return Math.abs(a.trackedHours - b.trackedHours) + tzMinutesApart(a, b) / 60;
}

/**
 * Groups one tier's queue into crews, longest-waiting first. A normal match
 * is 3 people within 10 tracked hours and 3 timezone hours of each other, so
 * one dropout doesn't end the crew. Someone who has waited a day (or
 * everyone, once signup closes within 2 days) gets the closest 2 people
 * available instead, or a crew of 2 if only one is left. Returns user IDs.
 */
export function matchQueue(
  candidates: QueueCandidate[],
  opts: { now: Date; signupClosesAt: Date },
): number[][] {
  const urgent =
    opts.signupClosesAt.getTime() - opts.now.getTime() <=
    MATCH_URGENT_BEFORE_CLOSE_MS;
  const pool = [...candidates].sort(
    (a, b) => a.waitingSince.getTime() - b.waitingSince.getTime(),
  );
  const groups: number[][] = [];
  const skipped = new Set<number>();

  for (;;) {
    const anchor = pool.find((c) => !skipped.has(c.userId));
    if (!anchor) break;
    const others = pool
      .filter((c) => c.userId !== anchor.userId)
      .sort((a, b) => distance(anchor, a) - distance(anchor, b));
    if (others.length === 0) break;

    const relaxed =
      urgent ||
      opts.now.getTime() - anchor.waitingSince.getTime() >=
        MATCH_RELAX_AFTER_MS;

    let picked: QueueCandidate[] | null = null;
    const close = others.filter((o) => goodPair(anchor, o));
    // the third has to suit both of the others, not just the anchor
    const second = close.slice(1).find((o) => goodPair(close[0], o));
    if (second) {
      picked = [close[0], second];
    } else if (relaxed) {
      picked = others.slice(0, CREW_MAX_SIZE - 1);
    }

    if (!picked) {
      skipped.add(anchor.userId);
      continue;
    }
    const group = [anchor, ...picked];
    groups.push(group.map((c) => c.userId));
    for (const c of group) pool.splice(pool.indexOf(c), 1);
  }

  return groups;
}

// --- names and codes --------------------------------------------------------

const NAME_ADJECTIVES = [
  'Crispy',
  'Golden',
  'Toasty',
  'Speedy',
  'Sunny',
  'Brave',
  'Cozy',
  'Lucky',
  'Fluffy',
  'Mighty',
  'Sleepy',
  'Sweet',
];
const NAME_FISH = [
  'Koi',
  'Carp',
  'Sea Bream',
  'Mackerel',
  'Minnows',
  'Guppies',
  'Tuna',
  'Goldfish',
  'Pufferfish',
  'Catfish',
  'Anchovies',
  'Sardines',
];

/** A name for a crew that didn't pick one (and for matched crews). */
export function randomCrewName(): string {
  const adj = NAME_ADJECTIVES[randomInt(NAME_ADJECTIVES.length)];
  const fish = NAME_FISH[randomInt(NAME_FISH.length)];
  return `${adj} ${fish}`;
}

// No 0/o, 1/l/i, so a code read aloud or typed from a screenshot works.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function randomInviteCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}
