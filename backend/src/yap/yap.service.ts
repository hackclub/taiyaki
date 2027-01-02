import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import {
  easternParts,
  huddleChannel,
  ignoredHuddleUsers,
} from '../huddles/huddle-time';
import { isSlackBot } from '../huddles/slack-bots';
import { FishService } from './fish.service';

/** A Slack `message` event, or a message from conversations.history/replies. */
export interface SlackMessageEvent {
  type?: string;
  subtype?: string;
  channel?: string;
  user?: string;
  ts?: string;
  bot_id?: string;
  deleted_ts?: string;
  thread_ts?: string;
  reply_count?: number;
  text?: string;
}

export interface YapRow {
  slackUserId: string;
  count: number;
}

// Real messages people typed. Everything else (joins, bot posts, edits,
// topic changes…) doesn't count.
const COUNTED_SUBTYPES = new Set([
  undefined,
  'thread_broadcast',
  'file_share',
  'me_message',
]);

/** The channel whose messages are counted: SLACK_YAP_CHANNEL, else the huddle channel. */
export function yapChannel(): string | null {
  return process.env.SLACK_YAP_CHANNEL?.trim() || huddleChannel();
}

/** A real message from a person (bots, by flag or by name, never count). */
async function countable(m: SlackMessageEvent): Promise<boolean> {
  return (
    !!m.user &&
    !!m.ts &&
    !m.bot_id &&
    COUNTED_SUBTYPES.has(m.subtype) &&
    !(await isSlackBot(m.user))
  );
}

function tsToDate(ts: string): Date {
  return new Date(Number(ts) * 1000);
}

/**
 * Counts messages in the yap channel for /taiyaki yap and the daily post.
 * New messages arrive as Slack `message` events (message.channels); deleted
 * ones are removed. On the first start with an empty log, the channel's
 * history (thread replies included) is backfilled once in the background.
 */
@Injectable()
export class YapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(YapService.name);

  constructor(
    private prisma: PrismaService,
    private fish: FishService,
  ) {}

  onApplicationBootstrap() {
    // Not awaited: the backfill can take a while and shouldn't hold up boot.
    void this.backfillIfEmpty().catch((err) =>
      this.logger.error(`Yap backfill failed: ${err}`),
    );
  }

  /** Handles one Slack `message` event. Safe to repeat (Slack retries). */
  async onEvent(event: SlackMessageEvent): Promise<void> {
    const channelId = yapChannel();
    if (!channelId || event.channel !== channelId) return;

    if (event.subtype === 'message_deleted' && event.deleted_ts) {
      await this.prisma.slackMessage.deleteMany({
        where: { channelId, ts: event.deleted_ts },
      });
      return;
    }
    if (!(await countable(event))) return;
    const { count } = await this.prisma.slackMessage.createMany({
      data: [
        {
          channelId,
          ts: event.ts,
          slackUserId: event.user,
          postedAt: tsToDate(event.ts),
        },
      ],
      skipDuplicates: true,
    });
    // Only for a message seen for the first time, so Slack's retries don't
    // roll again.
    if (count && !ignoredHuddleUsers().includes(event.user)) {
      await this.fish.maybeCatch(event.user, channelId, event.thread_ts);
    }
  }

  /** Messages per person since `since` (null = all time), most first. */
  async leaderboard(since: Date | null): Promise<YapRow[]> {
    const channelId = yapChannel();
    if (!channelId) return [];
    const rows = await this.prisma.slackMessage.groupBy({
      by: ['slackUserId'],
      where: {
        channelId,
        slackUserId: { notIn: ignoredHuddleUsers() },
        ...(since ? { postedAt: { gte: since } } : {}),
      },
      _count: { _all: true },
    });
    return rows
      .map((r) => ({ slackUserId: r.slackUserId, count: r._count._all }))
      .sort((a, b) => b.count - a.count);
  }

  /** One person's messages per Eastern day since `since`. */
  async daily(slackUserId: string, since: Date): Promise<Map<string, number>> {
    const channelId = yapChannel();
    const daily = new Map<string, number>();
    if (!channelId) return daily;
    const rows = await this.prisma.slackMessage.findMany({
      where: { channelId, slackUserId, postedAt: { gte: since } },
      select: { postedAt: true },
    });
    for (const { postedAt } of rows) {
      const key = easternParts(postedAt).dateKey;
      daily.set(key, (daily.get(key) ?? 0) + 1);
    }
    return daily;
  }

  private async backfillIfEmpty(): Promise<void> {
    const channelId = yapChannel();
    if (!channelId || !process.env.SLACK_BOT_TOKEN) return;
    if (await this.prisma.slackMessage.count({ where: { channelId } })) return;

    this.logger.log(`Backfilling message counts for ${channelId}…`);
    let saved = 0;
    let cursor: string | undefined;
    do {
      const page = await this.slackGet('conversations.history', {
        channel: channelId,
        limit: '200',
        ...(cursor ? { cursor } : {}),
      });
      const batch: SlackMessageEvent[] = [];
      for (const m of (page.messages ?? []) as SlackMessageEvent[]) {
        if (await countable(m)) batch.push(m);
        if (m.reply_count && m.ts)
          batch.push(...(await this.replies(channelId, m.ts)));
      }
      saved += await this.save(channelId, batch);
      cursor = page.response_metadata?.next_cursor || undefined;
    } while (cursor);
    this.logger.log(`Backfilled ${saved} messages for ${channelId}.`);
  }

  /** A thread's replies (not its parent), countable ones only. */
  private async replies(channelId: string, threadTs: string) {
    const out: SlackMessageEvent[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.slackGet('conversations.replies', {
        channel: channelId,
        ts: threadTs,
        limit: '200',
        ...(cursor ? { cursor } : {}),
      });
      for (const m of (page.messages ?? []) as SlackMessageEvent[]) {
        if (m.ts !== threadTs && (await countable(m))) out.push(m);
      }
      cursor = page.response_metadata?.next_cursor || undefined;
    } while (cursor);
    return out;
  }

  private async save(channelId: string, messages: SlackMessageEvent[]) {
    if (!messages.length) return 0;
    const { count } = await this.prisma.slackMessage.createMany({
      data: messages.map((m) => ({
        channelId,
        ts: m.ts,
        slackUserId: m.user,
        postedAt: tsToDate(m.ts),
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /** GET a Slack Web API method with the bot token, waiting out rate limits. */
  private async slackGet(
    method: string,
    params: Record<string, string>,
  ): Promise<{
    ok: boolean;
    error?: string;
    messages?: unknown[];
    response_metadata?: { next_cursor?: string };
  }> {
    for (;;) {
      const response = await fetch(
        `https://slack.com/api/${method}?${new URLSearchParams(params).toString()}`,
        { headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` } },
      );
      if (response.status === 429) {
        const wait = Number(response.headers.get('retry-after')) || 5;
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      const data = (await response.json()) as {
        ok: boolean;
        error?: string;
        messages?: unknown[];
        response_metadata?: { next_cursor?: string };
      };
      if (!data.ok) throw new Error(`${method}: ${data.error}`);
      return data;
    }
  }
}
