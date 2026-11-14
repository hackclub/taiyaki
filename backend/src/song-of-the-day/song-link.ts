// Turns the Link a person pasted into Airtable into something the dashboard
// can play: a YouTube video id or a Spotify track id. Pure functions, so the
// parsing is easy to test on its own.

export type SongProvider = 'youtube' | 'spotify';

export interface ParsedSongLink {
  provider: SongProvider;
  /** YouTube video id (11 chars) or Spotify track id (22 chars). */
  id: string;
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

/**
 * Accepts the links people copy from the share buttons:
 * - youtube.com/watch?v=ID (also m., music.), youtu.be/ID,
 *   youtube.com/shorts/ID, /embed/ID and /live/ID
 * - open.spotify.com/track/ID, with or without an intl-xx/ prefix
 * Anything else (playlists, albums, other sites) returns null.
 */
export function parseSongLink(raw: string): ParsedSongLink | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    return youtube(parts[0]);
  }
  if (YOUTUBE_HOSTS.has(host)) {
    if (parts[0] === 'watch') return youtube(url.searchParams.get('v'));
    if (['shorts', 'embed', 'live'].includes(parts[0]))
      return youtube(parts[1]);
    return null;
  }
  if (host === 'open.spotify.com') {
    const rest = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    if (rest[0] === 'track' && rest[1] && SPOTIFY_ID.test(rest[1])) {
      return { provider: 'spotify', id: rest[1] };
    }
    return null;
  }
  return null;
}

function youtube(id: string | null | undefined): ParsedSongLink | null {
  return id && YOUTUBE_ID.test(id) ? { provider: 'youtube', id } : null;
}

/** Today's date in New York as YYYY-MM-DD, the same day the QOTD uses. */
export function todayInNewYork(now: Date = new Date()): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * The song to show: the one dated today, or else the most recent one before
 * today. Future dates never show, so tomorrow's song stays a surprise. When
 * two rows share a date, the one created last wins.
 */
export function pickSong<T extends { date: string; createdTime: string }>(
  songs: T[],
  today: string,
): T | null {
  let best: T | null = null;
  for (const song of songs) {
    if (song.date > today) continue;
    if (
      !best ||
      song.date > best.date ||
      (song.date === best.date && song.createdTime > best.createdTime)
    ) {
      best = song;
    }
  }
  return best;
}
