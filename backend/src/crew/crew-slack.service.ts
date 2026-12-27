import { Injectable, Logger } from '@nestjs/common';

interface SlackResponse {
  ok: boolean;
  error?: string;
  channel?: { id: string };
}

/** How long to wait for Slack to answer one request. */
const TIMEOUT_MS = 5000;
/** Times to wait and try again when Slack says we're going too fast. */
const RATE_LIMIT_RETRIES = 2;

/**
 * The Fih: a real Slack user (not a bot) that runs crew group DMs. It posts
 * with that user's own token, SLACK_CREW_USER_TOKEN (xoxp-…), which needs the
 * user scopes chat:write, im:write and mpim:write. Unset (local dev), every
 * post is skipped and the rest of Crew works the same.
 */
@Injectable()
export class CrewSlackService {
  private readonly logger = new Logger(CrewSlackService.name);

  private get token(): string | undefined {
    return process.env.SLACK_CREW_USER_TOKEN || undefined;
  }

  get enabled(): boolean {
    return !!this.token;
  }

  /**
   * Opens (or reopens) the group DM between the Fih and these people, and
   * posts in it. The same people always get the same group DM back from
   * Slack; a different set gets a new one. Returns the channel ID.
   */
  async postToGroup(
    slackUserIds: string[],
    text: string,
  ): Promise<string | null> {
    const ids = [...new Set(slackUserIds.filter(Boolean))];
    if (!this.token || ids.length === 0) return null;
    const channel = await this.open(ids);
    if (!channel) return null;
    return (await this.post(channel, text)) ? channel : null;
  }

  /** A private DM from the Fih to one person. */
  async dm(slackUserId: string, text: string): Promise<boolean> {
    if (!this.token || !slackUserId) return false;
    const channel = await this.open([slackUserId]);
    return channel ? this.post(channel, text) : false;
  }

  private async open(slackUserIds: string[]): Promise<string | null> {
    const data = await this.call('conversations.open', {
      users: slackUserIds.join(','),
    });
    return data?.channel?.id ?? null;
  }

  private async post(channel: string, text: string): Promise<boolean> {
    const data = await this.call('chat.postMessage', {
      channel,
      text,
      unfurl_links: false,
      unfurl_media: false,
    });
    return !!data;
  }

  /** Null if Slack refused it, or didn't answer in time. Never throws. */
  private async call(
    method: string,
    body: Record<string, unknown>,
    retries = RATE_LIMIT_RETRIES,
  ): Promise<SlackResponse | null> {
    try {
      const res = await fetch(`https://slack.com/api/${method}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 429 && retries > 0) {
        const wait = Number(res.headers.get('retry-after')) || 5;
        await new Promise((r) => setTimeout(r, wait * 1000));
        return await this.call(method, body, retries - 1);
      }
      const data = (await res.json()) as SlackResponse;
      if (!data.ok) {
        this.logger.warn(`Slack ${method} failed: ${data.error}`);
        return null;
      }
      return data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Slack ${method} failed: ${msg}`);
      return null;
    }
  }
}
