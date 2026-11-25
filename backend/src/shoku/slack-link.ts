/**
 * Reads a Slack message link ("Copy link" on a message), e.g.
 *   https://hackclub.slack.com/archives/C0123ABC/p1732550000123456
 *   https://hackclub.slack.com/archives/C0123ABC/p1732550000123456?thread_ts=1732549000.000100&cid=C0123ABC
 * and returns the channel and the ts of the thread it belongs to: the
 * `thread_ts` for a link to a reply, otherwise the message itself.
 */
export function parseSlackMessageLink(
  url: string,
): { channel: string; threadTs: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (!/(^|\.)slack\.com$/.test(parsed.hostname)) return null;

  const match = parsed.pathname.match(
    /\/archives\/([CGD][A-Z0-9]+)\/p(\d{16})\/?$/,
  );
  if (!match) return null;
  const [, channel, digits] = match;

  const threadTs = parsed.searchParams.get('thread_ts');
  if (threadTs && /^\d+\.\d+$/.test(threadTs)) return { channel, threadTs };
  return { channel, threadTs: `${digits.slice(0, 10)}.${digits.slice(10)}` };
}
