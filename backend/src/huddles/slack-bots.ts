import { ignoredHuddleUsers } from './huddle-time';

// Whether each Slack user is a bot. Accounts don't change between bot and
// person, so answers are kept for as long as the server runs, shared by the
// huddle tracker and the message counter.
const known = new Map<string, boolean>();

/**
 * Whether a Slack user is a bot, for leaving them out of huddle time and
 * message counts. Bots can't join huddles, so huddle music bots (HuddleFM…)
 * are regular accounts that Slack's is_bot misses; names ending in "[bot]"
 * and usernames ending in "-bot" count too, as does anyone in
 * HUDDLE_IGNORE_USERS. Asks Slack once per user with the bot token. If Slack
 * can't say, they count as a person.
 */
export async function isSlackBot(slackUserId: string): Promise<boolean> {
  if (slackUserId === 'USLACKBOT') return true;
  if (ignoredHuddleUsers().includes(slackUserId)) return true;
  const cached = known.get(slackUserId);
  if (cached !== undefined) return cached;

  try {
    const response = await fetch(
      `https://slack.com/api/users.info?user=${encodeURIComponent(slackUserId)}`,
      { headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` } },
    );
    const data = (await response.json()) as {
      ok: boolean;
      user?: {
        is_bot?: boolean;
        name?: string;
        real_name?: string;
        profile?: { real_name?: string; display_name?: string };
      };
    };
    if (!data.ok) return false;
    const u = data.user;
    const names = [
      u?.real_name,
      u?.profile?.real_name,
      u?.profile?.display_name,
    ];
    const bot =
      !!u?.is_bot ||
      names.some((n) => typeof n === 'string' && /\[bot\]\s*$/i.test(n)) ||
      (typeof u?.name === 'string' && /[-_.]bot$/i.test(u.name));
    known.set(slackUserId, bot);
    return bot;
  } catch {
    return false;
  }
}
