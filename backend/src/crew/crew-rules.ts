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
  /** No new crews or joins for the tier after this. */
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

/** A name for a crew that didn't pick one. */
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
