import { Injectable, Logger } from '@nestjs/common';
import { isSlackBot } from './slack-bots';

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
  user?: string;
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
  /** ts of the "A huddle started" message, for replying in its thread. */
  threadTs: string;
}

/** How far back to look for the message of a huddle that's still going. */
const SCAN_HOURS = 24;
/** Pages of 200 messages to read when looking for it, at most. */
const MAX_PAGES = 5;
/**
 * The first look after a restart goes further: a long huddle's message can be
 * more than a day old and under thousands of newer ones.
 */
const FIRST_SCAN_HOURS = 48;
const FIRST_MAX_PAGES = 30;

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
  /** Channels already searched the long way since startup. */
  private readonly scanned = new Set<string>();
  /** Rooms already warned about having no participants, to log it once. */
  private readonly warnedEmpty = new Set<string>();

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
      if (room) return this.toHuddle(room, known);
      this.liveTs.delete(channelId);
    }

    const message = await this.findLive(channelId);
    if (!message) return null;
    this.liveTs.set(channelId, message.ts);
    return this.toHuddle(message.room, message.ts);
  }

  /**
   * Who sent a thread reply "also to the channel" between two times: how
   * lock-in devlogs are posted. Throws if Slack refuses.
   */
  async broadcasters(
    channelId: string,
    from: Date,
    to: Date,
  ): Promise<Set<string>> {
    const users = new Set<string>();
    let cursor: string | undefined;
    do {
      const params: Record<string, string> = {
        oldest: String(from.getTime() / 1000),
        latest: String(to.getTime() / 1000),
        limit: '200',
      };
      if (cursor) params.cursor = cursor;
      const data = await this.call(channelId, params);
      for (const m of data.messages ?? []) {
        if (m.subtype === 'thread_broadcast' && m.user) users.add(m.user);
      }
      cursor = data.has_more
        ? data.response_metadata?.next_cursor || undefined
        : undefined;
    } while (cursor);
    return users;
  }

  /** Newest message of a huddle that hasn't ended. */
  private async findLive(channelId: string): Promise<HistoryMessage | null> {
    const first = !this.scanned.has(channelId);
    const hours = first ? FIRST_SCAN_HOURS : SCAN_HOURS;
    const pages = first ? FIRST_MAX_PAGES : MAX_PAGES;
    const oldest = String(Date.now() / 1000 - hours * 3600);
    let cursor: string | undefined;
    for (let page = 0; page < pages; page++) {
      const params: Record<string, string> = { oldest, limit: '200' };
      if (cursor) params.cursor = cursor;
      const data = await this.call(channelId, params);
      const found = (data.messages ?? []).find((m) => live(m));
      if (found) {
        this.scanned.add(channelId);
        return found;
      }
      cursor = data.response_metadata?.next_cursor || undefined;
      if (!data.has_more || !cursor) break;
    }
    // Only set once the search finishes, so a Slack error retries it in full.
    this.scanned.add(channelId);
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

  private async toHuddle(
    room: HuddleRoom,
    threadTs: string,
  ): Promise<ChannelHuddle> {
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
    const isBot = await Promise.all(everyone.map((id) => isSlackBot(id)));
    const members = everyone.filter((_, i) => !isBot[i]);
    return { callId: room.id, members, threadTs };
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
