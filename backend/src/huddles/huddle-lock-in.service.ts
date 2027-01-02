import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { STALE_MS, huddleChannel } from './huddle-time';
import type { ChannelHuddle } from './huddle-room.service';

/** Message subtypes that still count as someone being active. */
const ACTIVE_SUBTYPES = ['file_share', 'thread_broadcast'];

/**
 * Channels (besides the huddle channel) where a message keeps a lock-in
 * going: SLACK_LOCK_IN_ACTIVITY_CHANNELS, comma-separated channel IDs.
 */
function activityChannels(): string[] {
  return (process.env.SLACK_LOCK_IN_ACTIVITY_CHANNELS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/** How long someone counts before the public "still here?" check. */
export const CHECK_AFTER_MS = 2 * 60 * 60 * 1000;
/** How long they have to answer it before their time pauses. */
export const ANSWER_WITHIN_MS = 15 * 60 * 1000;
/** Back within this long after dropping out and their choice still stands. */
const REJOIN_GRACE_MS = 10 * 60 * 1000;

export const LOCK_IN_ACTION = 'huddle_lock_in';
export const CHILL_ACTION = 'huddle_chill';
export const STILL_HERE_ACTION = 'huddle_still_here';
export const LOCK_OUT_ACTION = 'huddle_lock_out';

type Status = 'asked' | 'locked' | 'chilling' | 'paused';

interface Plan {
  /** Present and locked in: their huddle time counts this minute. */
  counted: Set<string>;
  /** Paused this poll for not answering: end their time at the check. */
  pausedAt: Map<string, Date>;
}

/**
 * Opt-out huddle tracking. Joining the huddle locks you in, and shoku! says so
 * privately in the huddle's thread with a button to lock out. Every 2 hours a public thread
 * message checks on everyone due; anyone who doesn't answer within 15 minutes
 * is paused from the check, and can start again with the button or by
 * mentioning shoku! in #taiyaki. Messages in the huddle channel (or the
 * activity channels) count as being there, so busy people aren't asked. State
 * lives in HuddleLockIn, one row per
 * person per huddle. See docs/huddle-tracking.md.
 */
@Injectable()
export class HuddleLockInService {
  private readonly logger = new Logger(HuddleLockInService.name);

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  /**
   * Runs once a minute from the tracker with who's in the huddle. Asks new
   * joiners, sends due check-ins, pauses non-answers, and says whose time
   * counts this minute.
   */
  async poll(
    channelId: string,
    huddle: ChannelHuddle,
    now: Date,
  ): Promise<Plan> {
    const plan: Plan = { counted: new Set(), pausedAt: new Map() };
    const rows = await this.prisma.huddleLockIn.findMany({
      where: { callId: huddle.callId },
    });
    const byUser = new Map(rows.map((r) => [r.slackUserId, r]));
    // People who ran `/taiyaki track off`: never asked, so never counted
    // unless they lock in themselves by mentioning shoku!.
    const optedOut = new Set(
      (
        await this.prisma.huddleOptOut.findMany({
          where: { slackUserId: { in: huddle.members } },
          select: { slackUserId: true },
        })
      ).map((o) => o.slackUserId),
    );
    const joined: string[] = [];
    const due: string[] = [];

    for (const userId of huddle.members) {
      const row = byUser.get(userId);
      const away = row
        ? now.getTime() - row.lastSeenAt.getTime() > REJOIN_GRACE_MS
        : false;

      if (!row || away) {
        // New to this huddle, or back after a real break: lock them in and
        // offer a way out (opted-out people are quietly just chilling).
        const quiet = optedOut.has(userId);
        const data = {
          status: quiet ? 'chilling' : 'locked',
          askedAt: now,
          confirmedAt: quiet ? null : now,
          checkSentAt: null,
          lastSeenAt: now,
        };
        if (row) {
          await this.prisma.huddleLockIn.update({
            where: { id: row.id },
            data,
          });
        } else {
          await this.prisma.huddleLockIn.create({
            data: {
              ...data,
              channelId,
              callId: huddle.callId,
              slackUserId: userId,
            },
          });
        }
        if (!quiet) {
          joined.push(userId);
          plan.counted.add(userId);
        }
        continue;
      }

      await this.prisma.huddleLockIn.update({
        where: { id: row.id },
        data: { lastSeenAt: now },
      });
      // Asked under the old opt-in flow and never answered: lock them in.
      if (row.status === 'asked' && !optedOut.has(userId)) {
        await this.confirm(row.id);
        plan.counted.add(userId);
        continue;
      }
      if (row.status !== 'locked') continue;

      if (
        row.checkSentAt &&
        now.getTime() - row.checkSentAt.getTime() >= ANSWER_WITHIN_MS
      ) {
        // No answer: stop counting from when we asked.
        await this.prisma.huddleLockIn.update({
          where: { id: row.id },
          data: { status: 'paused' },
        });
        plan.pausedAt.set(userId, row.checkSentAt);
        await this.ephemeral(
          channelId,
          userId,
          huddle.threadTs,
          "looks like you stepped away, so i paused your lock-in time :zzz: tap lock in or @shoku i'm back! when you're back",
          [this.button('lock in', LOCK_IN_ACTION, huddle.callId, 'primary')],
        );
        continue;
      }

      plan.counted.add(userId);
      const since = row.confirmedAt ?? row.askedAt;
      if (
        !row.checkSentAt &&
        now.getTime() - since.getTime() >= CHECK_AFTER_MS
      ) {
        due.push(userId);
      }
    }

    for (const userId of joined) {
      await this.ephemeral(
        channelId,
        userId,
        huddle.threadTs,
        "hi hi :D you're locked in, i'm tracking your time :thumbsup-dino: or are you locking out like a bum?",
        [
          this.button(
            "i'm locking out like a bum",
            LOCK_OUT_ACTION,
            huddle.callId,
          ),
        ],
      );
    }

    if (due.length) {
      const until = new Date(now.getTime() + ANSWER_WITHIN_MS);
      const ok = await this.post(
        channelId,
        huddle.threadTs,
        `${due.map((id) => `<@${id}>`).join(' ')} still locked in? tap the button if you're still here! i'll check back at ${clock(until)} :thumbsup-dino:`,
        [
          this.button(
            'still locked in!',
            STILL_HERE_ACTION,
            huddle.callId,
            'primary',
          ),
        ],
      );
      if (ok) {
        await this.prisma.huddleLockIn.updateMany({
          where: { callId: huddle.callId, slackUserId: { in: due } },
          data: { checkSentAt: now },
        });
      }
    }

    return plan;
  }

  /**
   * `/lock in`: whether you're locked in right now, with the button to change
   * it. Only people in the huddle have anything to change.
   */
  async status(userId: string) {
    const row = await this.prisma.huddleLockIn.findFirst({
      where: {
        slackUserId: userId,
        lastSeenAt: { gte: new Date(Date.now() - STALE_MS) },
      },
      orderBy: { lastSeenAt: 'desc' },
    });
    if (!row) {
      return {
        text: "you're not locked in. hop in the huddle first (if you just did, give me a minute) and then try again :D",
      };
    }

    const locked = row.status === 'locked';
    const text = locked
      ? "you're locked in! i'm tracking your time :thumbsup-dino:"
      : "you're not locked in, so i'm not counting your time. want me to?";
    const button = locked
      ? this.button('lock out', LOCK_OUT_ACTION, row.callId)
      : this.button('lock in', LOCK_IN_ACTION, row.callId, 'primary');
    return { text, blocks: this.blocks(text, [button]) };
  }

  /** A lock-in button press. Returns the text for the person who pressed it. */
  async onAction(
    actionId: string,
    callId: string,
    userId: string,
  ): Promise<string | null> {
    const actions = [
      LOCK_IN_ACTION,
      CHILL_ACTION,
      STILL_HERE_ACTION,
      LOCK_OUT_ACTION,
    ];
    if (!actions.includes(actionId)) return null;
    const row = await this.prisma.huddleLockIn.findUnique({
      where: { callId_slackUserId: { callId, slackUserId: userId } },
    });
    const inHuddle = row && Date.now() - row.lastSeenAt.getTime() <= STALE_MS;
    if (!inHuddle) return "you're not in the huddle right now! hop in first :D";

    if (actionId === CHILL_ACTION) {
      await this.setStatus(row.id, 'chilling');
      return "no worries, enjoy chilling! i won't count this one :D";
    }
    if (actionId === LOCK_OUT_ACTION) {
      await this.setStatus(row.id, 'chilling');
      return "locked out! i've stopped counting, and your time so far is saved :D";
    }
    if (actionId === STILL_HERE_ACTION && row.status === 'locked') {
      await this.confirm(row.id);
      return 'yay, still counting! see you in 2 hours :thumbsup-dino:';
    }
    await this.confirm(row.id);
    return "locked in! i'm tracking your time now :thumbsup-dino:";
  }

  /**
   * Any Slack message the bot can see. In the huddle channel, mentioning
   * shoku! while in the huddle starts (or keeps) counting, so nobody has to
   * rejoin after a pause. Any other message from someone locked in, in the
   * huddle channel (threads too, so a reply under the check-in counts) or in
   * a SLACK_LOCK_IN_ACTIVITY_CHANNELS channel, quietly counts as "still here":
   * it answers an open check-in and the next one comes 2 hours later.
   */
  async onMessage(event: {
    channel?: string;
    user?: string;
    text?: string;
    ts?: string;
    thread_ts?: string;
    subtype?: string;
    bot_id?: string;
  }): Promise<void> {
    if (!event.user || !event.channel || event.bot_id) return;
    // Plain messages, plus ones with files and thread replies sent to the
    // channel too; not joins, edits or deletions.
    if (event.subtype && !ACTIVE_SUBTYPES.includes(event.subtype)) return;

    const inHuddleChannel = event.channel === huddleChannel();
    if (!inHuddleChannel && !activityChannels().includes(event.channel)) {
      return;
    }

    const botId = inHuddleChannel ? await this.slack.getBotUserId() : null;
    if (!event.subtype && botId && event.text?.includes(`<@${botId}>`)) {
      await this.onMention(event);
      return;
    }

    // Only someone already locked in and still in the huddle.
    await this.prisma.huddleLockIn.updateMany({
      where: {
        slackUserId: event.user,
        status: 'locked',
        lastSeenAt: { gte: new Date(Date.now() - STALE_MS) },
      },
      data: { confirmedAt: new Date(), checkSentAt: null },
    });
  }

  /** "@shoku i'm back!" in the huddle channel. */
  private async onMention(event: {
    channel?: string;
    user?: string;
    ts?: string;
    thread_ts?: string;
  }): Promise<void> {
    const row = await this.prisma.huddleLockIn.findFirst({
      where: {
        channelId: event.channel,
        slackUserId: event.user,
        lastSeenAt: { gte: new Date(Date.now() - STALE_MS) },
      },
      orderBy: { lastSeenAt: 'desc' },
    });
    const thread = event.thread_ts ?? event.ts;
    if (!row) {
      await this.ephemeral(
        event.channel,
        event.user,
        thread,
        'hop in the huddle first and then i can count your time :D',
      );
      return;
    }
    const wasLocked = row.status === 'locked' && !row.checkSentAt;
    await this.confirm(row.id);
    await this.ephemeral(
      event.channel,
      event.user,
      thread,
      wasLocked
        ? "you're already locked in, keep going! :thumbsup-dino:"
        : 'welcome back! counting your lock-in time again :thumbsup-dino:',
    );
  }

  /**
   * `/taiyaki track [on|off]`. With no argument it flips the setting.
   * Returns the reply for the person who ran it.
   */
  async setTracking(userId: string, want?: 'on' | 'off'): Promise<string> {
    const isOff = !!(await this.prisma.huddleOptOut.findUnique({
      where: { slackUserId: userId },
    }));
    const turnOff = want ? want === 'off' : !isOff;

    if (turnOff) {
      await this.prisma.huddleOptOut.upsert({
        where: { slackUserId: userId },
        create: { slackUserId: userId },
        update: {},
      });
      // Already locked in somewhere? Stop pinging them there too.
      await this.prisma.huddleLockIn.updateMany({
        where: {
          slackUserId: userId,
          status: { in: ['asked', 'locked', 'paused'] },
        },
        data: { status: 'chilling', checkSentAt: null },
      });
      return "okay! i won't ask about lock-ins or check in on you anymore. if you ever want to lock in anyway, just @shoku in the channel while you're in the huddle. `/taiyaki track on` turns the messages back on :thumbsup-dino:";
    }

    await this.prisma.huddleOptOut.deleteMany({
      where: { slackUserId: userId },
    });
    return "yay! i'll ask about tracking your lock-in time the next time you join the huddle :thumbsup-dino:";
  }

  private confirm(id: number) {
    return this.prisma.huddleLockIn.update({
      where: { id },
      data: { status: 'locked', confirmedAt: new Date(), checkSentAt: null },
    });
  }

  private setStatus(id: number, status: Status) {
    return this.prisma.huddleLockIn.update({ where: { id }, data: { status } });
  }

  private button(
    text: string,
    actionId: string,
    callId: string,
    style?: 'primary',
  ) {
    return {
      type: 'button',
      text: { type: 'plain_text', text, emoji: true },
      action_id: actionId,
      value: callId,
      ...(style ? { style } : {}),
    };
  }

  private blocks(text: string, buttons?: Record<string, unknown>[]) {
    return [
      { type: 'section', text: { type: 'mrkdwn', text } },
      ...(buttons?.length ? [{ type: 'actions', elements: buttons }] : []),
    ];
  }

  /** A message only `user` sees, in the huddle's thread. */
  private async ephemeral(
    channel: string,
    user: string,
    threadTs: string,
    text: string,
    buttons?: Record<string, unknown>[],
  ): Promise<boolean> {
    return this.call('chat.postEphemeral', {
      channel,
      user,
      thread_ts: threadTs,
      text,
      blocks: this.blocks(text, buttons),
    });
  }

  /** A message everyone sees, in the huddle's thread. */
  private post(
    channel: string,
    threadTs: string,
    text: string,
    buttons?: Record<string, unknown>[],
  ): Promise<boolean> {
    return this.call('chat.postMessage', {
      channel,
      thread_ts: threadTs,
      text,
      blocks: this.blocks(text, buttons),
      unfurl_links: false,
    });
  }

  private async call(method: string, body: Record<string, unknown>) {
    try {
      const response = await fetch(`https://slack.com/api/${method}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (!data.ok) this.logger.warn(`${method} failed: ${data.error}`);
      return data.ok;
    } catch (err) {
      this.logger.warn(`${method} threw: ${err}`);
      return false;
    }
  }
}

/** "3:45pm ET". */
function clock(d: Date): string {
  return `${d
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/New_York',
    })
    .replace(' ', '')
    .toLowerCase()} ET`;
}
