import { Injectable, Logger } from '@nestjs/common';
import { ignoredHuddleUsers } from './huddle-time';

/** The `room` Slack attaches to the "A huddle started" message in a channel. */
interface HuddleRoom {
  id: string;
  participants?: string[];
  has_ended?: boolean;
  date_end?: number;
}

interface HistoryMessage {
  ts: string;
  subtype?: string;
  room?: HuddleRoom;
}

interface HistoryResponse {
  ok: boolean;
  error?: string;
  messages?: HistoryMessage[];
  has_more?: boolean;
  response_metadata?: { next_cursor?: string };
}

export interface ChannelHuddle {
  callId: string;
  members: string[];
}

/** How far back to look for the message of a huddle that's still going. */
const SCAN_HOURS = 24;
/** Pages of 200 messages to read when looking for it, at most. */
const MAX_PAGES = 5;

/**
 * Finds who is in a channel's huddle with the bot token. When a huddle starts,
 * Slack posts a `huddle_thread` message in the channel whose `room` lists the
 * current participants and says whether it has ended. Reading that message
 * with conversations.history needs only `channels:history` and the bot being
 * in the channel: no personal Slack session.
 */
@Injectable()
export class HuddleRoomService {
  private readonly logger = new Logger(HuddleRoomService.name);
  /** ts of the live huddle's message per channel, so each poll reads one message. */
  private readonly liveTs = new Map<string, string>();
  /** Rooms already warned about having no participants, to log it once. */
  private readonly warnedEmpty = new Set<string>();
  /** Whether each Slack user is a bot. Bots never change, so it's kept forever. */
  private readonly bots = new Map<string, boolean>();

  /** The live huddle in a channel, or null if there isn't one. Throws if Slack refuses. */
  async fetch(channelId: string): Promise<ChannelHuddle | null> {
    const known = this.liveTs.get(channelId);
    if (known) {
      const [message] = await this.history(channelId, {
        oldest: known,
        latest: known,
        inclusive: 'true',
        limit: '1',
      });
      const room = live(message);
      if (room) return this.toHuddle(room);
      this.liveTs.delete(channelId);
    }

    const message = await this.findLive(channelId);
    if (!message) return null;
    this.liveTs.set(channelId, message.ts);
    return this.toHuddle(message.room);
  }

  /** Newest message of a huddle that hasn't ended, from the last SCAN_HOURS. */
  private async findLive(channelId: string): Promise<HistoryMessage | null> {
    const oldest = String(Date.now() / 1000 - SCAN_HOURS * 3600);
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const params: Record<string, string> = { oldest, limit: '200' };
      if (cursor) params.cursor = cursor;
      const data = await this.call(channelId, params);
      const found = (data.messages ?? []).find((m) => live(m));
      if (found) return found;
      cursor = data.response_metadata?.next_cursor || undefined;
      if (!data.has_more || !cursor) break;
    }
    return null;
  }

  private async history(
    channelId: string,
    params: Record<string, string>,
  ): Promise<HistoryMessage[]> {
    return (await this.call(channelId, params)).messages ?? [];
  }

  private async call(
    channelId: string,
    params: Record<string, string>,
  ): Promise<HistoryResponse> {
    const token = process.env.SLACK_BOT_TOKEN;
    if (!token) throw new Error('SLACK_BOT_TOKEN is not set');

    const query = new URLSearchParams({ channel: channelId, ...params });
    const response = await fetch(
      `https://slack.com/api/conversations.history?${query.toString()}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (response.status === 429) {
      throw new Error('conversations.history is rate limited');
    }
    const data = (await response.json()) as HistoryResponse;
    if (!data.ok) throw new Error(explain(data.error, channelId));
    return data;
  }

  private async toHuddle(room: HuddleRoom): Promise<ChannelHuddle> {
    const everyone = room.participants ?? [];
    if (!everyone.length && !this.warnedEmpty.has(room.id)) {
      // If this shows up while people are in the huddle, Slack isn't filling
      // in participants for bot reads and this approach won't work.
      this.warnedEmpty.add(room.id);
      this.logger.warn(
        `Huddle ${room.id} is live but Slack lists no participants`,
      );
    }
    // Bots (recorders, note takers…) aren't tracked, so they never reach the
    // leaderboards or the daily shoutout.
    const isBot = await Promise.all(everyone.map((id) => this.isBot(id)));
    const members = everyone.filter((_, i) => !isBot[i]);
    return { callId: room.id, members };
  }

  /**
   * Asks Slack once per user. Bots can't join huddles, so huddle music bots
   * (HuddleFM…) are regular accounts and is_bot misses them; names ending in
   * "[bot]" or usernames ending in "-bot" count too, as does anyone in
   * HUDDLE_IGNORE_USERS. If Slack can't say, they count as a person.
   */
  private async isBot(slackUserId: string): Promise<boolean> {
    if (slackUserId === 'USLACKBOT') return true;
    if (ignoredHuddleUsers().includes(slackUserId)) return true;
    const known = this.bots.get(slackUserId);
    if (known !== undefined) return known;

    try {
      const response = await fetch(
        `https://slack.com/api/users.info?user=${encodeURIComponent(slackUserId)}`,
        { headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` } },
      );
      const data = (await response.json()) as {
        ok: boolean;
        user?: {
          is_bot?: boolean;
          name?: string;
          real_name?: string;
          profile?: { real_name?: string; display_name?: string };
        };
      };
      if (!data.ok) return false;
      const u = data.user;
      const names = [
        u?.real_name,
        u?.profile?.real_name,
        u?.profile?.display_name,
      ];
      const bot =
        !!u?.is_bot ||
        names.some((n) => typeof n === 'string' && /\[bot\]\s*$/i.test(n)) ||
        (typeof u?.name === 'string' && /[-_.]bot$/i.test(u.name));
      this.bots.set(slackUserId, bot);
      return bot;
    } catch {
      return false;
    }
  }
}

function live(message: HistoryMessage | undefined): HuddleRoom | null {
  const room = message?.room;
  if (message?.subtype !== 'huddle_thread' || !room) return null;
  if (room.has_ended || room.date_end) return null;
  return room;
}

function explain(error: string | undefined, channelId: string): string {
  if (error === 'not_in_channel') {
    return `the bot isn't in ${channelId}; invite it to the channel`;
  }
  if (error === 'missing_scope') {
    return 'the bot is missing channels:history; add it and reinstall the app';
  }
  return `conversations.history ${channelId}: ${error}`;
}
