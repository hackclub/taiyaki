import { Injectable, Logger } from '@nestjs/common';
import {
  parseSongLink,
  pickSong,
  todayInNewYork,
  type SongProvider,
} from './song-link';
import { SongOfTheDayResponse } from './dto/song-of-the-day-response.dto';

interface SongRow {
  id: string;
  createdTime: string;
  title: string;
  artist: string | null;
  link: string;
  date: string;
  coverUrl: string | null;
  provider: SongProvider;
  embedId: string;
}

// The table only changes when someone edits Airtable, and every attendee's
// dashboard asks for the song, so the rows are kept in memory for a while
// instead of hitting Airtable (5 requests/second per base) on every load.
const CACHE_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

@Injectable()
export class SongOfTheDayService {
  private readonly logger = new Logger(SongOfTheDayService.name);
  private readonly AIRTABLE_API_KEY = process.env.YSWS_AIRTABLE_API_KEY;
  private readonly YSWS_BASE_ID = process.env.YSWS_BASE_ID;
  private readonly SOTD_TABLE_ID = process.env.YSWS_SOTD_TABLE_ID;

  private rows: SongRow[] | null = null;
  private fetchedAt = 0;
  private inFlight: Promise<SongRow[] | null> | null = null;
  // Spotify covers by track id. A track's art doesn't change, so these are
  // kept for as long as the server runs. Promises, so dashboards loading at
  // the same moment share one lookup.
  private spotifyCovers = new Map<string, Promise<string | null>>();
  private warnedUnset = false;

  /**
   * The song dated today in New York, or the most recent one before today
   * when today has none. Future rows are never returned.
   */
  /** Forget the cached rows, so the next read sees a fresh pick or sync. */
  refresh(): void {
    this.fetchedAt = 0;
  }

  async getSong(): Promise<SongOfTheDayResponse> {
    const rows = await this.loadRows();
    const row = rows ? pickSong(rows, todayInNewYork()) : null;
    if (!row) return { song: null };

    return {
      song: {
        title: row.title,
        artist: row.artist,
        date: row.date,
        provider: row.provider,
        embedId: row.embedId,
        link: row.link,
        coverUrl: row.coverUrl ?? (await this.defaultCover(row)),
      },
    };
  }

  private async loadRows(): Promise<SongRow[] | null> {
    if (!this.AIRTABLE_API_KEY || !this.YSWS_BASE_ID || !this.SOTD_TABLE_ID) {
      if (!this.warnedUnset) {
        this.logger.log(
          'YSWS_AIRTABLE_API_KEY or YSWS_SOTD_TABLE_ID not set, song of the day is off.',
        );
        this.warnedUnset = true;
      }
      return null;
    }
    if (this.rows && Date.now() - this.fetchedAt < CACHE_MS) return this.rows;

    // One Airtable sweep at a time, however many dashboards ask at once.
    this.inFlight ??= this.fetchRows()
      .then((rows) => {
        if (rows) {
          this.rows = rows;
          this.fetchedAt = Date.now();
        }
        // On a failed fetch, keep showing the last good list.
        return this.rows;
      })
      .finally(() => {
        this.inFlight = null;
      });
    return this.inFlight;
  }

  private async fetchRows(): Promise<SongRow[] | null> {
    const rows: SongRow[] = [];
    let offset: string | undefined;
    try {
      do {
        const params = new URLSearchParams();
        params.set('filterByFormula', 'AND({Title}, {Link}, {Date})');
        for (const field of ['Title', 'Artist', 'Link', 'Date', 'Cover URL']) {
          params.append('fields[]', field);
        }
        params.set('pageSize', '100');
        if (offset) params.set('offset', offset);

        const response = await fetch(
          `https://api.airtable.com/v0/${this.YSWS_BASE_ID}/${this.SOTD_TABLE_ID}?${params.toString()}`,
          {
            headers: { Authorization: `Bearer ${this.AIRTABLE_API_KEY}` },
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          },
        );
        if (!response.ok) {
          const errorText = await response.text().catch(() => '');
          this.logger.error(
            `Airtable song fetch failed (${response.status}): ${errorText}`,
          );
          return null;
        }

        const page = (await response.json()) as {
          records: {
            id: string;
            createdTime: string;
            fields: Record<string, unknown>;
          }[];
          offset?: string;
        };
        for (const record of page.records) {
          const row = this.toRow(record);
          if (row) rows.push(row);
        }
        offset = page.offset;
      } while (offset);
    } catch (err) {
      this.logger.error('Airtable song fetch threw:', err);
      return null;
    }
    return rows;
  }

  private toRow(record: {
    id: string;
    createdTime: string;
    fields: Record<string, unknown>;
  }): SongRow | null {
    const text = (name: string) => {
      const value = record.fields[name];
      return typeof value === 'string' && value.trim() ? value.trim() : null;
    };
    const title = text('Title');
    const link = text('Link');
    const date = text('Date');
    if (!title || !link || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return null;
    }

    const parsed = parseSongLink(link);
    if (!parsed) {
      this.logger.warn(
        `Song "${title}" (${record.id}) has a link that isn't a YouTube video or Spotify track, skipping it.`,
      );
      return null;
    }

    const cover = text('Cover URL');
    return {
      id: record.id,
      createdTime: record.createdTime,
      title,
      artist: text('Artist'),
      link,
      date,
      coverUrl: cover && /^https:\/\//i.test(cover) ? cover : null,
      provider: parsed.provider,
      embedId: parsed.id,
    };
  }

  /** Cover art when the row has no Cover URL. */
  private async defaultCover(row: SongRow): Promise<string | null> {
    if (row.provider === 'youtube') {
      // mqdefault is 16:9 with no letterbox bars, so it crops cleanly to a disc.
      return `https://i.ytimg.com/vi/${row.embedId}/mqdefault.jpg`;
    }
    let cover = this.spotifyCovers.get(row.embedId);
    if (cover === undefined) {
      cover = this.fetchSpotifyCover(row.embedId);
      this.spotifyCovers.set(row.embedId, cover);
    }
    return cover;
  }

  private async fetchSpotifyCover(trackId: string): Promise<string | null> {
    // Spotify's oEmbed gives the album art. The host is fixed and the id
    // passed the strict track-id check in parseSongLink, so this never
    // fetches an arbitrary URL.
    const trackUrl = `https://open.spotify.com/track/${trackId}`;
    try {
      const response = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(trackUrl)}`,
        { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
      );
      if (!response.ok) return null;
      const body = (await response.json()) as { thumbnail_url?: unknown };
      return typeof body.thumbnail_url === 'string' &&
        body.thumbnail_url.startsWith('https://')
        ? body.thumbnail_url
        : null;
    } catch (err) {
      this.logger.warn(`Spotify cover lookup failed for ${trackId}: ${err}`);
      // Forget the failure so the next request tries again.
      this.spotifyCovers.delete(trackId);
      return null;
    }
  }
}
