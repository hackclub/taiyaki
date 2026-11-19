// Reads a public Spotify playlist without API keys, through Spotify's embed
// page (the one behind the "Embed playlist" share option). It carries the
// track list as JSON in a __NEXT_DATA__ script tag. Unofficial, so every
// field is checked and anything unexpected reads as "no tracks".

export interface PlaylistTrack {
  /** Spotify track id (22 chars). */
  id: string;
  title: string;
  artist: string | null;
}

const PLAYLIST_ID = /^[A-Za-z0-9]{22}$/;
const TRACK_URI = /^spotify:track:([A-Za-z0-9]{22})$/;

/**
 * A playlist id from what someone pasted: the id itself, a
 * spotify:playlist:… URI, or an open.spotify.com/playlist/… link (with or
 * without intl-xx/ and ?si=…). Anything else returns null.
 */
export function parsePlaylistId(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (PLAYLIST_ID.test(value)) return value;

  const uri = value.match(/^spotify:playlist:([A-Za-z0-9]{22})$/);
  if (uri) return uri[1];

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.hostname.toLowerCase() !== 'open.spotify.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const rest = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
  return rest[0] === 'playlist' && rest[1] && PLAYLIST_ID.test(rest[1])
    ? rest[1]
    : null;
}

/** The tracks in the embed page's HTML, in playlist order. Episodes are skipped. */
export function tracksFromEmbedHtml(html: string): PlaylistTrack[] {
  const match = html.match(
    /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/,
  );
  if (!match) return [];

  let data: unknown;
  try {
    data = JSON.parse(match[1]);
  } catch {
    return [];
  }
  const list = (
    data as {
      props?: {
        pageProps?: { state?: { data?: { entity?: { trackList?: unknown } } } };
      };
    }
  )?.props?.pageProps?.state?.data?.entity?.trackList;
  if (!Array.isArray(list)) return [];

  const tracks: PlaylistTrack[] = [];
  for (const item of list as Record<string, unknown>[]) {
    const id =
      typeof item?.uri === 'string' ? item.uri.match(TRACK_URI)?.[1] : null;
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (!id || !title) continue;
    const artist =
      typeof item.subtitle === 'string' && item.subtitle.trim()
        ? item.subtitle.trim()
        : null;
    tracks.push({ id, title, artist });
  }
  return tracks;
}

/**
 * Today's track: one per day, in playlist order, starting over at the end.
 * Counted in whole days since 1970 so every server agrees, and tomorrow is
 * always the next track.
 */
export function trackForDay<T>(tracks: T[], day: string): T | null {
  if (!tracks.length) return null;
  const [y, m, d] = day.split('-').map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  return tracks[((days % tracks.length) + tracks.length) % tracks.length];
}
