import { escapeMrkdwn } from '../slack/mrkdwn';
import { CREW_TICKET_HOURS, CrewTier } from './crew-rules';

/**
 * What shuon (the Fih, the crew Slack user) says. shuon types in lowercase, in
 * short lines, and gets excited. Slack mrkdwn, so every crew name and person's
 * name goes through plain() first: people choose those themselves.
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

/** "tue, jan 5", in New York time like the dates themselves. */
export function formatCrewDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'America/New_York',
  })
    .format(d)
    .toLowerCase();
}

const mention = (slackId: string) => `<@${slackId}>`;

const modeName = (tier: CrewTier) => tier.name.toLowerCase();

/** Posted when a crew forms, and again for the new group when someone joins. */
export function welcomeText(args: {
  crewName: string;
  tier: CrewTier;
  slackIds: string[];
  joinedSlackId?: string;
}): string {
  const { crewName, tier, slackIds, joinedSlackId } = args;
  const people = slackIds.map(mention).join(', ');
  const hello = joinedSlackId
    ? `:wave: ${mention(joinedSlackId)} just joined *${plain(crewName)}*! that makes ${slackIds.length} of you: ${people}`
    : `:fish: hi ${people}! it's me, shuon the fih. you're a crew now!! *${plain(crewName)}*`;
  return [
    hello,
    [
      `you picked *${modeName(tier)} mode*, so:`,
      `• everyone ships *${tier.targetHours} hours* by *${formatCrewDate(tier.deadline)}*`,
      `• once they're all approved, your tickets cost *${tier.targetHours} hours* each instead of ${CREW_TICKET_HOURS}`,
    ].join('\n'),
    'LOCK IN GUYS!! :aga:',
  ].join('\n\n');
}
