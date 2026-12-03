import {
  CREW_FLAME_SECONDS,
  CREW_IDLE_DAYS,
  CREW_TARGET_HOURS,
  CrewStatus,
  CrewTier,
} from './crew-rules';

/** What the Fih (the crew Slack user) says. Slack mrkdwn. */

export function crewLink(): string {
  const base = process.env.FRONTEND_URL || 'https://taiyaki.hackclub.com';
  return `${base.replace(/\/$/, '')}/app?window=crew`;
}

const FLAME_MINUTES = CREW_FLAME_SECONDS / 60;

/** "Sun, Dec 20", in New York time like the dates themselves. */
export function formatCrewDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  }).format(d);
}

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
    ? `:wave: ${mention(joinedSlackId)} just joined *${crewName}*! That makes ${slackIds.length} of you: ${slackIds.map(mention).join(', ')}.`
    : `:fish: Hi ${slackIds.map(mention).join(', ')}! I'm the Fih, and this is your crew, *${crewName}*.`;
  return [
    hello,
    `You're on the *${tier.name}* tier: everyone ships ${CREW_TARGET_HOURS} hours by *${formatCrewDate(tier.deadline)}*. Make it together and you each get *${tier.discountHours}h off* your ticket.`,
    `Keep the crew flame lit :fire: It burns on every day you *all* code ${FLAME_MINUTES} minutes or more.`,
    `I'll check in here every Monday. Your crew page: ${crewLink()}`,
  ].join('\n\n');
}

/** Posted to whoever's left after someone leaves or is removed. */
export function departureText(args: {
  crewName: string;
  name: string;
  removed: boolean;
  remaining: number;
  canInvite: boolean;
}): string {
  const { crewName, name, removed, remaining, canInvite } = args;
  const what = removed
    ? `${name} was removed from *${crewName}* after a week without coding.`
    : `${name} left *${crewName}*.`;
  const next =
    remaining === 1
      ? canInvite
        ? `You need at least one crewmate before signup closes, so send your invite link to a friend: ${crewLink()}`
        : `You keep your tier, so keep going!`
      : canInvite
        ? `There's room for one more if you want to invite someone: ${crewLink()}`
        : `You both keep your tier. Keep the flame lit!`;
  return `${what} ${next}`;
}

/** A private DM to someone removed by their crewmates. */
export function removedDmText(crewName: string): string {
  return `Your crewmates removed you from *${crewName}* after ${CREW_IDLE_DAYS} days without coding. No hard feelings! You can still qualify at ${CREW_TARGET_HOURS} hours on your own, or join a crew on a later tier: ${crewLink()}`;
}

/** A private nudge to one member who hasn't coded in a few days. */
export function nudgeText(crewName: string): string {
  return `Hey! I haven't seen you code in a few days :eyes: *${crewName}* keeps its flame lit when everyone codes ${FLAME_MINUTES} minutes a day. Even a short session today counts: ${crewLink()}`;
}

export interface CheckinMember {
  slackId: string;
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
  const weeksLeft = daysLeft / 7;

  const lines = members.map((m) => {
    const left = Math.max(0, CREW_TARGET_HOURS - m.trackedHours);
    const base = `• ${mention(m.slackId)}: ${fmtHours(m.trackedHours)} tracked, ${fmtHours(m.shippedHours)} shipped · coded ${m.daysCodedThisWeek} of the last 7 days`;
    if (left === 0) {
      return m.shippedHours >= CREW_TARGET_HOURS
        ? `${base} · shipped all ${CREW_TARGET_HOURS}! :white_check_mark:`
        : `${base} · enough tracked, now ship it by ${formatCrewDate(tier.deadline)}! :ship:`;
    }
    const perWeek = left / weeksLeft;
    const onPace = m.weekHours >= perWeek;
    return `${base} · needs ~${fmtHours(perWeek)} a week ${onPace ? ':white_check_mark: on pace' : ':warning: behind'}`;
  });

  const flame =
    flameStreak > 0
      ? `:fire: Your flame has been lit ${flameStreak} day${flameStreak === 1 ? '' : 's'} in a row.`
      : `:fire: Your flame is out. Light it again today: everyone codes ${FLAME_MINUTES} minutes.`;

  return [
    `:calendar: *Monday check-in for ${crewName}* · ${daysLeft} day${daysLeft === 1 ? '' : 's'} until ${formatCrewDate(tier.deadline)}`,
    flame,
    lines.join('\n'),
    `What are you each building this week?`,
  ].join('\n\n');
}

/** Posted once, right after the tier's date. */
export function resultText(args: {
  crewName: string;
  tier: CrewTier;
  status: CrewStatus;
}): string {
  const { crewName, tier, status } = args;
  if (status === 'made_it') return madeItText(crewName, tier);
  if (status === 'waiting') {
    return `:alarm_clock: Time's up, and all of *${crewName}* shipped ${CREW_TARGET_HOURS} hours by ${formatCrewDate(tier.deadline)}! :tada: Once review approves the hours, you each get *${tier.discountHours}h off* your ticket. I'll post here when that happens.`;
  }
  return `:alarm_clock: Time's up for *${crewName}*. Not everyone shipped ${CREW_TARGET_HOURS} hours by ${formatCrewDate(tier.deadline)}, so there's no crew discount this time. You can still qualify at ${CREW_TARGET_HOURS} hours, and join a crew on a later tier if one's open: ${crewLink()}`;
}

/** Posted once every member's hours are approved. */
export function madeItText(crewName: string, tier: CrewTier): string {
  return `:tada: *${crewName}* made it! Everyone's ${CREW_TARGET_HOURS} hours are approved, so you each get *${tier.discountHours}h off* your ticket. An organizer will add the hours to your balance soon.`;
}

/** A DM to someone whose crew never got a second member before signup closed. */
export function unformedText(crewName: string, tier: CrewTier): string {
  return `Signup for the *${tier.name}* tier closed before *${crewName}* got a second member, so it won't count. You can still start or join a crew on a later tier, or hop in the find-me-a-crew queue: ${crewLink()}`;
}
