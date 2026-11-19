import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SlackService } from '../slack/slack.service';
import {
  HuddleStatsService,
  sinceFromDays,
} from '../huddles/huddle-stats.service';
import { huddleChannel } from '../huddles/huddle-time';
import { SongOfTheDayService } from '../song-of-the-day/song-of-the-day.service';
import { SongPickService } from '../song-of-the-day/song-pick.service';
import { todayInNewYork } from '../song-of-the-day/song-link';
import { YapService, yapChannel } from '../yap/yap.service';
import { LockedInFriend, PostSong, Yapper, dailyPostText } from './daily-post';

/** How many of the week's top huddlers get a shoutout. */
const TOP_FRIENDS = 3;

interface DatedQuestion {
  id: string;
  question: string;
  createdTime: string;
}

@Injectable()
export class QuestionOfTheDayService {
  private readonly logger = new Logger(QuestionOfTheDayService.name);
  private readonly AIRTABLE_API_KEY = process.env.YSWS_AIRTABLE_API_KEY;
  private readonly YSWS_BASE_ID = process.env.YSWS_BASE_ID;
  private readonly QOTD_TABLE_ID = process.env.YSWS_QOTD_TABLE_ID;

  constructor(
    private slack: SlackService,
    private huddleStats: HuddleStatsService,
    private songs: SongOfTheDayService,
    private songPick: SongPickService,
    private yap: YapService,
  ) {}

  /**
   * shoku!'s daily post in the Taiyaki channel at 11:00 New York time: the top
   * three huddlers of the last 7 days, the song of the day (the same one the
   * website shows), then today's question: the row in the QOTD table in
   * Airtable whose Date is today (schema in airtable/SCHEMA.md). Any part can
   * be missing (no table, nothing dated today, tracking off, no song); with
   * none, nothing is posted. Skips if SLACK_QOTD_CHANNEL is unset (e.g. local
   * dev).
   */
  @Cron('0 11 * * *', { timeZone: 'America/New_York' })
  async handleDaily() {
    const channelId = process.env.SLACK_QOTD_CHANNEL;
    if (!channelId) {
      this.logger.log('SLACK_QOTD_CHANNEL not set, skipping the daily post.');
      return;
    }

    const next =
      this.AIRTABLE_API_KEY && this.QOTD_TABLE_ID
        ? await this.todaysQuestion()
        : null;
    if (!next) this.logger.warn('No question of the day dated today.');

    const text = await this.buildPost(next?.question ?? null);
    if (!text) {
      this.logger.warn('Nothing for the daily post today, nothing posted.');
      return;
    }

    // No link previews: the song link would otherwise unfurl into a big
    // Spotify player under the message.
    const result = await this.slack.postToChannel(channelId, text, undefined, {
      unfurl: false,
    });
    if (!result.success) {
      this.logger.warn(`Failed to post the daily post: ${result.error}`);
      return;
    }

    this.logger.log(
      `Posted the daily post${next ? ` with question ${next.id}` : ''}.`,
    );
  }

  /** The daily post's text, from live data. Public so it can be previewed. */
  /** Today's post exactly as it would go out now, for the admin preview. */
  async preview(): Promise<string | null> {
    const next =
      this.AIRTABLE_API_KEY && this.QOTD_TABLE_ID
        ? await this.todaysQuestion()
        : null;
    return this.buildPost(next?.question ?? null);
  }

  async buildPost(question: string | null): Promise<string | null> {
    return dailyPostText({
      friends: await this.topFriends(),
      yappers: await this.topYappers(),
      song: await this.todaysSong(),
      question,
    });
  }

  /** The last 7 days' top message senders, or null when counting is off. */
  private async topYappers(): Promise<Yapper[] | null> {
    if (!yapChannel()) return null;
    try {
      return (await this.yap.leaderboard(sinceFromDays(7))).slice(
        0,
        TOP_FRIENDS,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Couldn't read message counts: ${message}`);
      return null;
    }
  }

  /** Today's song, only if it really is today's (not an older fallback). */
  private async todaysSong(): Promise<PostSong | null> {
    try {
      // Make sure today's song is picked (it normally is, at midnight).
      await this.songPick.ensureToday();
      const { song } = await this.songs.getSong();
      if (!song || song.date !== todayInNewYork()) return null;
      return { title: song.title, artist: song.artist, link: song.link };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Couldn't read the song for the daily post: ${message}`,
      );
      return null;
    }
  }

  /** The last 7 days' top huddlers, or null when huddle tracking is off. */
  private async topFriends(): Promise<LockedInFriend[] | null> {
    if (!huddleChannel()) return null;
    try {
      const since = sinceFromDays(7);
      return this.huddleStats
        .leaderboard(await this.huddleStats.sessions(since), since)
        .filter((r) => r.seconds >= 60)
        .slice(0, TOP_FRIENDS);
    } catch (err) {
      // Better a post without the shoutout than no question at all.
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Couldn't read huddle time for the daily post: ${message}`,
      );
      return null;
    }
  }

  /** The row dated today (New York); if two share the date, the newest wins. */
  private async todaysQuestion(): Promise<DatedQuestion | null> {
    const today = todayInNewYork();
    const questions: DatedQuestion[] = [];
    let offset: string | undefined;
    do {
      const params = new URLSearchParams();
      // Date is a date-only field, which Airtable keeps at midnight UTC, so
      // formatting it gives back exactly the day typed in.
      params.set(
        'filterByFormula',
        `AND({Question}, DATETIME_FORMAT({Date}, 'YYYY-MM-DD') = '${today}')`,
      );
      params.append('fields[]', 'Question');
      params.set('pageSize', '100');
      if (offset) params.set('offset', offset);

      const response = await fetch(
        `https://api.airtable.com/v0/${this.YSWS_BASE_ID}/${this.QOTD_TABLE_ID}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${this.AIRTABLE_API_KEY}` } },
      );
      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        this.logger.error(
          `Airtable question fetch failed (${response.status}): ${errorText}`,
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
        const question = record.fields['Question'];
        if (typeof question !== 'string' || !question.trim()) continue;
        questions.push({
          id: record.id,
          question: question.trim(),
          createdTime: record.createdTime,
        });
      }
      offset = page.offset;
    } while (offset);

    questions.sort((a, b) => b.createdTime.localeCompare(a.createdTime));
    return questions[0] ?? null;
  }
}
