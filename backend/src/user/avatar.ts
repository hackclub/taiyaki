/**
 * A user's Slack profile picture, served by Hack Club's Cachet. The /r path
 * redirects straight to the image, so it works as an <img> src with nothing
 * fetched here. Unknown IDs get Cachet's default silhouette. Null when the
 * user has no linked Slack account.
 *
 * The URL carries the Slack ID, so it only goes to signed-in users (their own
 * profile and explore), never the public project page. See
 * docs/data-scoping.md.
 */
export function slackAvatarUrl(slackUserId: string | null): string | null {
  const id = slackUserId?.trim();
  return id
    ? `https://cachet.hackclub.com/users/${encodeURIComponent(id)}/r`
    : null;
}
