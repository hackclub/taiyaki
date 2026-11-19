import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { parseSongLink, todayInNewYork } from './song-link';
import { parsePlaylistId, tracksFromEmbedHtml } from './spotify-playlist';
import { SongOfTheDayService } from './song-of-the-day.service';

// Field names in the Songs of the Day table (airtable/SCHEMA.md).
const F = {
  title: 'Title',
  artist: 'Artist',
  link: 'Link',
  date: 'Date',
  played: 'Played',
  current: 'Current',
  position: 'Playlist Position',
} as const;

interface SongRecord {
  id: string;
  createdTime: string;
  title: string | null;
  link: string | null;
  date: string | null;
  played: boolean;
  current: boolean;
  position: number | null;
  spotifyId: string | null;
}

const FETCH_TIMEOUT_MS = 10_000;

/**
 * Keeps the Songs of the Day table in step with a Spotify playlist and picks
 * each day's song, so the website and shoku!'s daily post share one row.
 *
 * - Sync (hourly): every track in SPOTIFY_SOTD_PLAYLIST gets a row (Title,
 *   Artist, Link) and its Playlist Position. Tracks are read from Spotify's
 *   public embed page, no API keys. Nothing is ever deleted.
 * - Pick (just after midnight New York, and on boot): a row already dated
 *   today wins. Otherwise the first playlist row (by position) that isn't
 *   Played and isn't dated in the future gets today's Date. When every one is
 *   Played, Played is cleared on all of them and the playlist starts over in
 *   order. The pick is ticked Played and Current; Current is cleared elsewhere.
 */
@Injectable()
export class SongPickService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SongPickService.name);
  private readonly apiKey = process.env.YSWS_AIRTABLE_API_KEY;
  private readonly baseId = process.env.YSWS_BASE_ID;
  private readonly tableId = process.env.YSWS_SOTD_TABLE_ID;
  private readonly playlistId = parsePlaylistId(
    process.env.SPOTIFY_SOTD_PLAYLIST,
  );
  private pickedFor: string | null = null;
  private picking: Promise<void> | null = null;

  constructor(private songs: SongOfTheDayService) {}

  private get enabled() {
    return !!(this.apiKey && this.baseId && this.tableId);
  }

  onApplicationBootstrap() {
    if (!this.enabled) return;
    void (async () => {
      await this.syncPlaylist();
      await this.ensureToday();
    })().catch((err) => this.logger.error(`Song setup failed: ${err}`));
  }

  @Cron(CronExpression.EVERY_HOUR)
  async hourly() {
    if (!this.enabled) return;
    await this.syncPlaylist().catch((err) =>
      this.logger.error(`Playlist sync failed: ${err}`),
    );
  }

  @Cron('1 0 * * *', { timeZone: 'America/New_York' })
  async midnight() {
    if (!this.enabled) return;
    await this.ensureToday().catch((err) =>
      this.logger.error(`Song pick failed: ${err}`),
    );
  }

  /** Adds new playlist tracks to Airtable and keeps their positions current. */
  async syncPlaylist(): Promise<void> {
    if (!this.enabled || !this.playlistId) return;
    const response = await fetch(
      `https://open.spotify.com/embed/playlist/${this.playlistId}`,
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      },
    );
    if (!response.ok) throw new Error(`Spotify playlist ${response.status}`);
    const tracks = tracksFromEmbedHtml(await response.text());
    if (!tracks.length) {
      // Don't touch Airtable on an empty read: Spotify may have changed the page.
      this.logger.error(
        `Spotify playlist ${this.playlistId} had no tracks, or Spotify changed its embed page.`,
      );
      return;
    }

    const rows = await this.loadRows();
    const bySpotifyId = new Map<string, SongRecord>();
    for (const row of rows) {
      if (row.spotifyId && !bySpotifyId.has(row.spotifyId)) {
        bySpotifyId.set(row.spotifyId, row);
      }
    }

    const creates: Record<string, unknown>[] = [];
    const updates: { id: string; fields: Record<string, unknown> }[] = [];
    tracks.forEach((track, i) => {
      const position = i + 1;
      const row = bySpotifyId.get(track.id);
      if (!row) {
        creates.push({
          [F.title]: track.title,
          [F.artist]: track.artist ?? '',
          [F.link]: `https://open.spotify.com/track/${track.id}`,
          [F.position]: position,
        });
      } else if (row.position !== position) {
        updates.push({ id: row.id, fields: { [F.position]: position } });
      }
    });

    await this.write(
      'POST',
      creates.map((fields) => ({ fields })),
    );
    await this.write('PATCH', updates);
    if (creates.length || updates.length) {
      this.logger.log(
        `Playlist sync: added ${creates.length} songs, moved ${updates.length}.`,
      );
      this.songs.refresh();
    }
  }

  /** Picks today's song if it isn't already. Safe to call often. */
  async ensureToday(): Promise<void> {
    if (!this.enabled) return;
    const today = todayInNewYork();
    if (this.pickedFor === today) return;
    this.picking ??= this.pick(today).finally(() => {
      this.picking = null;
    });
    await this.picking;
  }

  private async pick(today: string): Promise<void> {
    const rows = await this.loadRows();
    const newest = (a: SongRecord, b: SongRecord) =>
      b.createdTime.localeCompare(a.createdTime);

    let chosen = rows
      .filter((r) => r.date === today && r.title && r.link)
      .sort(newest)[0];

    const updates = new Map<string, Record<string, unknown>>();
    const set = (id: string, fields: Record<string, unknown>) =>
      updates.set(id, { ...updates.get(id), ...fields });

    if (!chosen) {
      // Playlist rows that could play today: not scheduled for a later day.
      const pool = rows
        .filter(
          (r) =>
            r.position !== null &&
            r.title &&
            r.link &&
            !(r.date && r.date > today),
        )
        .sort((a, b) => a.position - b.position);
      let next = pool.find((r) => !r.played);
      if (!next && pool.length) {
        // Every song has had its day: start the playlist over.
        for (const r of pool) set(r.id, { [F.played]: false });
        next = pool[0];
        this.logger.log('Every playlist song has been played, starting over.');
      }
      if (!next) {
        this.logger.warn('No song to pick for today.');
        this.pickedFor = today;
        return;
      }
      chosen = next;
      set(chosen.id, { [F.date]: today });
    }

    set(chosen.id, { [F.played]: true, [F.current]: true });
    for (const r of rows) {
      if (r.current && r.id !== chosen.id) set(r.id, { [F.current]: false });
    }

    await this.write(
      'PATCH',
      [...updates].map(([id, fields]) => ({ id, fields })),
    );
    this.pickedFor = today;
    this.songs.refresh();
    this.logger.log(`Song of the day for ${today}: "${chosen.title}".`);
  }

  private async loadRows(): Promise<SongRecord[]> {
    const rows: SongRecord[] = [];
    let offset: string | undefined;
    do {
      const params = new URLSearchParams({ pageSize: '100' });
      for (const name of Object.values(F)) params.append('fields[]', name);
      if (offset) params.set('offset', offset);
      const response = await fetch(`${this.url()}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(
          `Airtable songs read ${response.status}: ${await response.text().catch(() => '')}`,
        );
      }
      const page = (await response.json()) as {
        records: {
          id: string;
          createdTime: string;
          fields: Record<string, unknown>;
        }[];
        offset?: string;
      };
      for (const r of page.records) {
        const text = (k: string) =>
          typeof r.fields[k] === 'string' && r.fields[k].trim()
            ? r.fields[k].trim()
            : null;
        const link = text(F.link);
        const parsed = link ? parseSongLink(link) : null;
        const position = r.fields[F.position];
        rows.push({
          id: r.id,
          createdTime: r.createdTime,
          title: text(F.title),
          link,
          date: text(F.date),
          played: r.fields[F.played] === true,
          current: r.fields[F.current] === true,
          position: typeof position === 'number' ? position : null,
          spotifyId: parsed?.provider === 'spotify' ? parsed.id : null,
        });
      }
      offset = page.offset;
    } while (offset);
    return rows;
  }

  /** Creates (POST) or updates (PATCH) records, 10 per request (Airtable's limit). */
  private async write(
    method: 'POST' | 'PATCH',
    records: { id?: string; fields: Record<string, unknown> }[],
  ): Promise<void> {
    for (let i = 0; i < records.length; i += 10) {
      const response = await fetch(this.url(), {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          records: records.slice(i, i + 10),
          typecast: true,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new Error(
          `Airtable songs ${method} ${response.status}: ${await response.text().catch(() => '')}`,
        );
      }
      // Airtable allows 5 requests a second per base.
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  private url() {
    return `https://api.airtable.com/v0/${this.baseId}/${this.tableId}`;
  }
}
