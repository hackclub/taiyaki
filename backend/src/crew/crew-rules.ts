import { randomInt } from 'crypto';

/**
 * Crew rules, kept in code: change a date or discount here and redeploy. See
 * docs/crew.md for why they are what they are.
 */

/** What the Taiyaki Ticket costs, in approved hours: the bar members work toward. */
export const CREW_TARGET_HOURS = 75;
export const CREW_MIN_SIZE = 2;
export const CREW_MAX_SIZE = 3;
/** Coding a member needs on a day for the crew flame (UserDailyActivity rows start here). */
export const CREW_FLAME_SECONDS = 30 * 60;
/** The Fih privately nudges a member after this many days without a 30-minute day. */
export const CREW_NUDGE_AFTER_DAYS = 3;
export const CREW_NAME_MAX_LENGTH = 40;
/** Hours each person is fined if their crew doesn't make it (see owesFine). */
export const CREW_FINE_HOURS = 2;
/** You can leave a crew for this long after joining it. After that nobody gets out, and nobody can be removed. */
export const CREW_LEAVE_HOURS = 24;

/** The Taiyaki Ticket's shop item in production. */
export const CREW_TICKET_ITEM_ID = 190;

/**
 * The shop item crews have to buy. CREW_TICKET_ITEM_ID in the environment
 * overrides it, for a database where the ticket has another ID. Read on each
 * call, since main.ts loads .env after this file.
 */
export function ticketItemId(): number {
  const fromEnv = Number(process.env.CREW_TICKET_ITEM_ID);
  return Number.isInteger(fromEnv) && fromEnv > 0
    ? fromEnv
    : CREW_TICKET_ITEM_ID;
}

export type CrewTierKey = 'easy' | 'medium' | 'hard';

export interface CrewTier {
  key: CrewTierKey;
  name: string;
  /** Hours off the ticket for every member, if they all buy it in time. */
  discountHours: number;
  /** Everyone must have bought the Taiyaki Ticket by this moment. */
  deadline: Date;
  /** No new crews or joins for the tier after this. */
  signupClosesAt: Date;
}

/**
 * The end of a day in New York, where Hack Club is. Every crew date falls in
 * January, when New York is on EST (UTC-5).
 */
function endOfDayInNewYork(ymd: string): Date {
  return new Date(`${ymd}T23:59:59.999-05:00`);
}

/** Easiest first: more time, less off. Signup closes 3 days before each date. */
export const CREW_TIERS: readonly CrewTier[] = [
  {
    key: 'easy',
    name: 'Easy',
    discountHours: 2,
    deadline: endOfDayInNewYork('2027-01-14'),
    signupClosesAt: endOfDayInNewYork('2027-01-11'),
  },
  {
    key: 'medium',
    name: 'Medium',
    discountHours: 3,
    deadline: endOfDayInNewYork('2027-01-10'),
    signupClosesAt: endOfDayInNewYork('2027-01-07'),
  },
  {
    key: 'hard',
    name: 'Hard',
    discountHours: 5,
    deadline: endOfDayInNewYork('2027-01-05'),
    signupClosesAt: endOfDayInNewYork('2027-01-02'),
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

/** Whether a ticket bought at `boughtAt` (null: no ticket) counts for the tier. */
export function boughtInTime(tier: CrewTier, boughtAt: Date | null): boolean {
  return !!boughtAt && boughtAt.getTime() <= tier.deadline.getTime();
}

/**
 * Whether a member counts as having their ticket: they bought it by the date,
 * or an organizer has marked their discount given. The mark settles it, because
 * giving the discount can mean refunding the ticket so they can buy it again
 * for less, and that mustn't undo the crew's result.
 */
export function ticketCounts(
  tier: CrewTier,
  boughtAt: Date | null,
  discountGivenAt: Date | null,
): boolean {
  return !!discountGivenAt || boughtInTime(tier, boughtAt);
}

/**
 * Where one member stands:
 * - has_ticket: bought the Taiyaki Ticket by the date (see ticketCounts)
 * - missed: the date passed and they hadn't, whatever their hours
 * - approved: 75 hours approved, so they can buy it
 * - awaiting_review: shipped enough, but some of it is still in review
 * - in_progress: not there yet
 */
export type CrewMemberStatus =
  'in_progress' | 'awaiting_review' | 'approved' | 'has_ticket' | 'missed';

export function memberStatus(args: {
  /** Has a ticket that counts (ticketCounts). */
  ticketInTime: boolean;
  hours: { shipped: number; approved: number; pending: boolean };
  pastDeadline: boolean;
}): CrewMemberStatus {
  const { ticketInTime, hours, pastDeadline } = args;
  if (ticketInTime) return 'has_ticket';
  if (pastDeadline) return 'missed';
  if (hours.approved >= CREW_TARGET_HOURS) return 'approved';
  if (hours.shipped >= CREW_TARGET_HOURS && hours.pending) {
    return 'awaiting_review';
  }
  return 'in_progress';
}

/**
 * Where a crew stands:
 * - forming: fewer than 2 members, signup still open
 * - unformed: signup closed before it reached 2; it doesn't count
 * - active: formed, the date hasn't passed, someone still needs their ticket
 * - made_it: everyone has a ticket, so everyone is owed the discount. Happens
 *   as soon as the last one buys theirs, often before the date
 * - missed: the date passed and someone had no ticket, so nobody gets it
 */
export type CrewStatus =
  'forming' | 'unformed' | 'active' | 'made_it' | 'missed';

export function crewStatus(args: {
  tier: CrewTier;
  formed: boolean;
  now: Date;
  /** The people in it now, not those who left. */
  memberStatuses: CrewMemberStatus[];
}): CrewStatus {
  const { tier, formed, now, memberStatuses } = args;
  if (!formed) return isSignupOpen(tier, now) ? 'forming' : 'unformed';
  // The size check is for a crew that shrank to one after signup closed: it
  // stays formed, but one person isn't a crew.
  if (
    memberStatuses.length >= CREW_MIN_SIZE &&
    memberStatuses.every((s) => s === 'has_ticket')
  ) {
    return 'made_it';
  }
  return isPastDeadline(tier, now) ? 'missed' : 'active';
}

/** The last moment someone can leave the crew they joined then. */
export function leaveBy(joinedAt: Date): Date {
  return new Date(joinedAt.getTime() + CREW_LEAVE_HOURS * 3_600_000);
}

/**
 * Whether someone can still leave their crew. After their first
 * CREW_LEAVE_HOURS nobody can back out on their crewmates. Someone on their own
 * has nobody to back out on, and would be stuck in a crew that can't make it.
 */
export function canLeave(args: {
  joinedAt: Date;
  /** How many people are in the crew now, them included. */
  size: number;
  now: Date;
}): boolean {
  return args.size < CREW_MIN_SIZE || args.now <= leaveBy(args.joinedAt);
}

/**
 * Whether someone owes the fine (CREW_FINE_HOURS): they're in a crew that missed
 * its date, ticket or not. Like the discount, it's everyone or no one.
 *
 * Never if they left, which they can only do early on (see canLeave), or if
 * they're the only one in it: one person can't make it, and that isn't their
 * doing.
 */
export function owesFine(args: {
  status: CrewStatus;
  left: boolean;
  /** How many people are in the crew, not counting those who left. */
  size: number;
}): boolean {
  return args.status === 'missed' && !args.left && args.size >= CREW_MIN_SIZE;
}

/**
 * Whether being in this crew still takes up your one place. That runs to the
 * date even if the crew has already made it: it's still the crew you're in,
 * and with a ticket you couldn't join another anyway.
 */
export function isOngoing(tier: CrewTier, formed: boolean, now: Date): boolean {
  return formed ? !isPastDeadline(tier, now) : isSignupOpen(tier, now);
}

// --- the crew flame -------------------------------------------------------

export interface FlameMember {
  /** The member's local date when they joined (YYYY-MM-DD). */
  joinedYmd: string;
  /** Local dates they coded 30 minutes or more. */
  days: Set<string>;
  /** The local date they got a ticket that counts; null while they haven't. */
  ticketYmd: string | null;
}

/**
 * Whether the flame was lit on a day: everyone in the crew still working
 * toward their ticket that day coded 30 minutes or more, each by their own
 * local date. Someone who joined later isn't needed for the days before, and
 * someone with a ticket isn't needed from the day they bought it.
 */
export function litOn(members: FlameMember[], ymd: string): boolean {
  const needed = members.filter(
    (m) => m.joinedYmd <= ymd && (!m.ticketYmd || ymd < m.ticketYmd),
  );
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
