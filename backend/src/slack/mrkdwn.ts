/**
 * Slack mrkdwn treats &, < and > as control characters. Escape any text people
 * wrote before posting it, or a name like "<!channel>" pings everyone.
 */
export function escapeMrkdwn(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
