import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SlackService } from '../slack/slack.service';
import {
  HuddleStatsService,
  sinceFromDays,
} from '../huddles/huddle-stats.service';
import { huddleChannel } from '../huddles/huddle-time';
import { LockedInFriend, dailyPostText } from './daily-post';

/** How many of the week's top huddlers get a shoutout. */
const TOP_FRIENDS = 3;

interface QueuedQuestion {
  id: string;
  question: string;
  order: number | null;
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
  ) {}

  /**
   * shoku!'s daily post in the Taiyaki channel at 11:00 New York time: the top
   * three huddlers of the last 7 days, then the next queued question. The
   * queue is the Questions of the Day table in Airtable (schema in
   * airtable/SCHEMA.md): the next question is the unposted row with the
   * lowest Order, then the oldest row. Either half can be missing (no table,
   * empty queue, tracking off); with neither, nothing is posted. Skips if
   * SLACK_QOTD_CHANNEL is unset (e.g. local dev).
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
        ? await this.nextQuestion()
        : null;
    if (!next) this.logger.warn('No question of the day queued.');

    const text = dailyPostText(await this.topFriends(), next?.question ?? null);
    if (!text) {
      this.logger.warn('Nothing for the daily post today, nothing posted.');
      return;
    }

    const result = await this.slack.postToChannel(channelId, text);
    if (!result.success) {
      this.logger.warn(`Failed to post the daily post: ${result.error}`);
      return;
    }

    if (next) await this.markPosted(next.id);
    this.logger.log(
      `Posted the daily post${next ? ` with question ${next.id}` : ''}.`,
    );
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

  private async nextQuestion(): Promise<QueuedQuestion | null> {
    const questions: QueuedQuestion[] = [];
    let offset: string | undefined;
    do {
      const params = new URLSearchParams();
      params.set('filterByFormula', 'AND({Question}, NOT({Posted At}))');
      params.append('fields[]', 'Question');
      params.append('fields[]', 'Order');
      params.set('pageSize', '100');
      if (offset) params.set('offset', offset);

      const response = await fetch(
        `https://api.airtable.com/v0/${this.YSWS_BASE_ID}/${this.QOTD_TABLE_ID}?${params.toString()}`,
        { headers: { Authorization: `Bearer ${this.AIRTABLE_API_KEY}` } },
      );
      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        this.logger.error(
          `Airtable question queue fetch failed (${response.status}): ${errorText}`,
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
        const order = record.fields['Order'];
        questions.push({
          id: record.id,
          question: (record.fields['Question'] as string).trim(),
          order: typeof order === 'number' ? order : null,
          createdTime: record.createdTime,
        });
      }
      offset = page.offset;
    } while (offset);

    // Rows with an Order go first (lowest wins); the rest go oldest first.
    questions.sort(
      (a, b) =>
        (a.order ?? Infinity) - (b.order ?? Infinity) ||
        a.createdTime.localeCompare(b.createdTime),
    );
    return questions[0] ?? null;
  }

  private async markPosted(recordId: string): Promise<void> {
    const response = await fetch(
      `https://api.airtable.com/v0/${this.YSWS_BASE_ID}/${this.QOTD_TABLE_ID}/${recordId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${this.AIRTABLE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: { 'Posted At': new Date().toISOString() },
        }),
      },
    );
    if (!response.ok) {
      // The question went out but stays unposted in Airtable, so it would be
      // asked again tomorrow. Loud so someone stamps it by hand.
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `Posted question ${recordId} but failed to stamp Posted At (${response.status}): ${errorText}`,
      );
    }
  }
}
