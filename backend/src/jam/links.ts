/**
 * Jam teams are found by their links: two projects are the same game when
 * both their GitHub repo and their playable link (usually itch.io) match.
 * These turn a link into a form where small differences don't count:
 * http or https, "www.", upper or lower case, a trailing "/", "#…" or "?…",
 * and ".git" on a repo. See docs/game-jam.md.
 */
export function normalizeLink(url: string | null | undefined): string | null {
  const raw = url?.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`,
    );
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname
    .toLowerCase()
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  return `${host}${path}`;
}

/** Whether two projects are the same game: both links present and matching. */
export function sameGame(
  a: { repoUrl: string | null; playableUrl: string | null },
  b: { repoUrl: string | null; playableUrl: string | null },
): boolean {
  const repoA = normalizeLink(a.repoUrl);
  const playA = normalizeLink(a.playableUrl);
  if (!repoA || !playA) return false;
  return (
    repoA === normalizeLink(b.repoUrl) && playA === normalizeLink(b.playableUrl)
  );
}
