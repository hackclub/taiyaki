import { escapeMrkdwn } from '../slack/mrkdwn';
import {
  CREW_FINE_HOURS,
  CREW_FLAME_SECONDS,
  CREW_IDLE_DAYS,
  CREW_LEAVE_HOURS,
  CREW_MIN_SIZE,
  CREW_TARGET_HOURS,
  CrewMemberStatus,
  CrewTier,
} from './crew-rules';

/**
 * What the Fih (the crew Slack user) says. Slack mrkdwn, so every crew name and
 * person's name goes through plain() first: people choose those themselves.
 */

const LOOKALIKES: Record<string, string> = {
  '*': '∗',
  _: 'ˍ',
  '~': '∼',
  '`': 'ˋ',
};

/** A name as plain text: no pings or links, and nothing that breaks the bold. */
const plain = (name: string) =>
  escapeMrkdwn(name).replace(/[*_~`]/g, (c) => LOOKALIKES[c]);

export function crewLink(): string {
  const base = process.env.FRONTEND_URL || 'https://taiyaki.hackclub.com';
  return `${base.replace(/\/$/, '')}/app?window=crew`;
}

const FLAME_MINUTES = CREW_FLAME_SECONDS / 60;

/** "Tue, Jan 5", in New York time like the dates themselves. */
export function formatCrewDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  }).format(d);
}

/** Hours can't be spent until they're approved, so the date alone is too late to ship. */
const SHIP_EARLY =
  'Hours need review before you can spend them, so ship a few days early.';

const mention = (slackId: string) => `<@${slackId}>`;

function fmtHours(n: number): string {
  return `${Math.round(n * 10) / 10}h`;
}

/** Posted when a crew forms, and again for the new group when someone joins. */
export function welcomeText(args: {
  crewName: string;
  tier: CrewTier;
  slackIds: string[];
  joinedSlackId?: string;
}): string {
  const { crewName, tier, slackIds, joinedSlackId } = args;
  const hello = joinedSlackId
    ? `:wave: ${mention(joinedSlackId)} just joined *${plain(crewName)}*! That makes ${slackIds.length} of you: ${slackIds.map(mention).join(', ')}.`
    : `:fish: Hi ${slackIds.map(mention).join(', ')}! I'm the Fih, and this is your crew, *${plain(crewName)}*.`;
  return [
    hello,
    `You're on *${tier.name}* mode: everyone buys their Taiyaki Ticket (${CREW_TARGET_HOURS} approved hours) by *${formatCrewDate(tier.deadline)}*. If you all do, you each get a *${tier.discountHours}-hour discount*. If you don't, you each get a *${CREW_FINE_HOURS}-hour fine*. You can only leave in your first ${CREW_LEAVE_HOURS} hours. ${SHIP_EARLY}`,
    `Keep the crew flame lit :fire: It burns on every day you *all* code ${FLAME_MINUTES} minutes or more. Once you have your ticket, it stops waiting on you.`,
    `I'll check in here every Monday. Your crew page: ${crewLink()}`,
  ].join('\n\n');
}

/** Posted to whoever's left after someone leaves or is removed. */
export function departureText(args: {
  crewName: string;
  tier: CrewTier;
  name: string;
  removed: boolean;
  remaining: number;
  canInvite: boolean;
  /** Everyone left has a ticket; the "made it" post says the rest. */
  madeIt: boolean;
}): string {
  const { crewName, tier, name, removed, remaining, canInvite, madeIt } = args;
  const what = removed
    ? `${plain(name)} was removed from *${plain(crewName)}* after a week without coding.`
    : `${plain(name)} left *${plain(crewName)}*.`;
  if (madeIt) return what;
  const next =
    remaining === 1
      ? canInvite
        ? `You need at least one crewmate before signup closes, so send your invite link to a friend: ${crewLink()}`
        : `Signup has closed and a crew needs two people, so this one can't get the discount any more. There's no fine for you either: you can leave it and join a crew with a later date if one's open: ${crewLink()}`
      : canInvite
        ? `There's room for one more if you want to invite someone: ${crewLink()}`
        : `You two are still on for ${formatCrewDate(tier.deadline)}. Keep the flame lit!`;
  return `${what} ${next}`;
}

/** A private DM to someone removed by their crewmates. */
export function removedDmText(crewName: string, fined: boolean): string {
  const fine = fined
    ? ` Signup had already closed, so you still get the ${CREW_FINE_HOURS}-hour fine, which an organizer takes by hand.`
    : ' No hard feelings!';
  return `Your crewmates removed you from *${plain(crewName)}* after ${CREW_IDLE_DAYS} days without coding.${fine} You can still get your Taiyaki Ticket on your own, or join another crew if signup's open: ${crewLink()}`;
}

/** A private nudge to one member who hasn't coded in a few days. */
export function nudgeText(crewName: string): string {
  return `Hey! I haven't seen you code in a few days :eyes: *${plain(crewName)}* keeps its flame lit when everyone codes ${FLAME_MINUTES} minutes a day. Even a short session today counts: ${crewLink()}`;
}

export interface CheckinMember {
  slackId: string;
  status: CrewMemberStatus;
  trackedHours: number;
  shippedHours: number;
  daysCodedThisWeek: number;
  weekHours: number;
}

/** The Monday check-in, in the crew's group DM. */
export function checkinText(args: {
  crewName: string;
  tier: CrewTier;
  now: Date;
  flameStreak: number;
  members: CheckinMember[];
}): string {
  const { crewName, tier, now, flameStreak, members } = args;
  const msLeft = tier.deadline.getTime() - now.getTime();
  const daysLeft = Math.max(1, Math.ceil(msLeft / 86_400_000));
  const date = formatCrewDate(tier.deadline);

  const flame =
    flameStreak > 0
      ? `:fire: Your flame has been lit ${flameStreak} day${flameStreak === 1 ? '' : 's'} in a row.`
      : `:fire: Your flame is out. Light it again today with ${FLAME_MINUTES} minutes each.`;

  return [
    `:calendar: *Monday check-in for ${plain(crewName)}* · ${daysLeft} day${daysLeft === 1 ? '' : 's'} to get your tickets (${date})`,
    flame,
    members.map((m) => checkinLine(m, daysLeft, date)).join('\n'),
    ...(members.some((m) => m.status === 'in_progress') ? [SHIP_EARLY] : []),
    `What are you each building this week?`,
  ].join('\n\n');
}

function checkinLine(m: CheckinMember, daysLeft: number, date: string): string {
  if (m.status === 'has_ticket') {
    return `• ${mention(m.slackId)}: has their ticket! :white_check_mark:`;
  }
  const base = `• ${mention(m.slackId)}: ${fmtHours(m.trackedHours)} tracked, ${fmtHours(m.shippedHours)} shipped · coded ${m.daysCodedThisWeek} of the last 7 days`;
  if (m.status === 'approved') {
    return `${base} · ${CREW_TARGET_HOURS}h approved, now buy your ticket by ${date}! :ticket:`;
  }
  if (m.status === 'awaiting_review') {
    return `${base} · shipped all ${CREW_TARGET_HOURS}, waiting on review`;
  }
  const left = CREW_TARGET_HOURS - m.trackedHours;
  if (left <= 0) return `${base} · enough tracked, now ship it! :ship:`;
  // a weekly pace means nothing with less than a week to go
  if (daysLeft < 7) return `${base} · ${fmtHours(left)} to go`;
  const perWeek = left / (daysLeft / 7);
  const onPace = m.weekHours >= perWeek;
  return `${base} · needs ~${fmtHours(perWeek)} a week ${onPace ? ':white_check_mark: on pace' : ':warning: behind'}`;
}

/** Posted once, as soon as everyone in the crew has their ticket. */
export function madeItText(crewName: string, tier: CrewTier): string {
  return `:tada: *${plain(crewName)}* made it! You all have your Taiyaki Tickets, so you each get a *${tier.discountHours}-hour discount*. An organizer gives it to each of you by hand. See you in Osaka!`;
}

/** Posted once, right after the tier's date, if the crew didn't make it. */
export function missedText(
  crewName: string,
  tier: CrewTier,
  members: number,
): string {
  const why =
    members < CREW_MIN_SIZE
      ? "There's only one of you left, and a crew needs two, so there's no crew discount this time, and no fine either"
      : `Not everyone had their Taiyaki Ticket by ${formatCrewDate(tier.deadline)}, so there's no crew discount this time, and each of you gets a *${CREW_FINE_HOURS}-hour fine*. An organizer takes it by hand`;
  return `:alarm_clock: Time's up for *${plain(crewName)}*. ${why}. Anyone still without one can buy it at ${CREW_TARGET_HOURS} approved hours, or join a crew with a later date if one's open: ${crewLink()}`;
}

/** A DM to someone whose crew never got a second member before signup closed. */
export function unformedText(crewName: string, tier: CrewTier): string {
  return `Signup for *${tier.name}* mode closed before *${plain(crewName)}* got a second member, so it won't count. You can still start or join a crew with a later date if one's open: ${crewLink()}`;
}
