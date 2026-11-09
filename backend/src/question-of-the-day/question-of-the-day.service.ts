import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SlackService } from '../slack/slack.service';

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

  constructor(private slack: SlackService) {}

  /**
   * Post the next queued question to the Taiyaki channel every day at 11:00
   * New York time. The queue is the Questions of the Day table in Airtable
   * (schema in airtable/SCHEMA.md): the next question is the unposted row with
   * the lowest Order, then the oldest row. Skips silently if the channel or
   * table env var is unset (e.g. local dev).
   */
  @Cron('0 11 * * *', { timeZone: 'America/New_York' })
  async handleDaily() {
    const channelId = process.env.SLACK_QOTD_CHANNEL;
    if (!channelId || !this.AIRTABLE_API_KEY || !this.QOTD_TABLE_ID) {
      this.logger.log(
        'SLACK_QOTD_CHANNEL or YSWS_QOTD_TABLE_ID not set, skipping question of the day.',
      );
      return;
    }

    const next = await this.nextQuestion();
    if (!next) {
      this.logger.warn('Question of the day queue is empty, nothing posted.');
      return;
    }

    const blocks: any[] = [
      {
        type: 'header',
        text: { type: 'plain_text', text: 'Question of the day', emoji: true },
      },
      { type: 'section', text: { type: 'mrkdwn', text: next.question } },
      {
        type: 'context',
        elements: [{ type: 'mrkdwn', text: 'Answer in the thread! 🐟' }],
      },
    ];

    const result = await this.slack.postToChannel(
      channelId,
      `Question of the day: ${next.question}`,
      blocks,
    );
    if (!result.success) {
      this.logger.warn(`Failed to post question of the day: ${result.error}`);
      return;
    }

    await this.markPosted(next.id);
    this.logger.log(`Posted question of the day (${next.id}).`);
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
          question: String(record.fields['Question']).trim(),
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
