import {
  Controller,
  HttpCode,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { verifySlackSignature } from '../slack-channels/slack-signature';
import { YapService, yapChannel } from '../yap/yap.service';
import { FishService } from '../yap/fish.service';
import { SlackService } from '../slack/slack.service';
import { HuddleStatsService, sinceFromDays } from './huddle-stats.service';
import { HuddleLockInService } from './huddle-lock-in.service';
import {
  bucketSessions,
  dateKeysBetween,
  easternParts,
  formatDuration,
  huddleChannel,
} from './huddle-time';

interface SlashCommandBody {
  command?: string;
  text?: string;
  user_id?: string;
  channel_id?: string;
}

/** Where /taiyaki replies are public (SLACK_COMMANDS_CHANNEL); private everywhere else. */
function publicCommandsChannel(): string | null {
  return process.env.SLACK_COMMANDS_CHANNEL?.trim() || null;
}

const LEADERBOARD_SIZE = 10;
const GRID_WEEKS = 6;

/**
 * The /taiyaki Slack slash command (register it with this URL and "Escape
 * channels, users, and links" turned on). Replies are ephemeral (only the
 * person who ran it sees them) except in SLACK_COMMANDS_CHANNEL, where
 * everyone does; all lowercase.
 *
 *   /taiyaki time [@someone]     huddle hours + heatmap
 *   /taiyaki all | week          huddle leaderboards
 *   /taiyaki yap [@someone]      messages sent in the channel + heatmap
 *   /taiyaki all yap | week yap  message leaderboards
 *   /taiyaki fish                your fish
 *   /taiyaki gamble <fish>       bet fish on a die roll (4–6 wins)
 *   /lock in                     are you locked in? with a button to change it
 * (`/taiyaki leaderboard [week]`, the old spelling, still works.)
 * `/lock` is a second slash command registered with the same URL.
 */
@ApiExcludeController()
@Controller('api/huddles/slack-command')
@Public()
export class HuddleCommandController {
  constructor(
    private stats: HuddleStatsService,
    private yap: YapService,
    private slack: SlackService,
    private lockIns: HuddleLockInService,
    private fish: FishService,
  ) {}

  @Post()
  @HttpCode(200)
  async handle(@Req() req: RawBodyRequest<Request>) {
    verifySlackSignature(req);

    const body = (req.body ?? {}) as SlashCommandBody;
    // Lock-in status has a button, so it's private even in the commands
    // channel.
    if (isLockCommand(body)) {
      return {
        response_type: 'ephemeral',
        ...(huddleChannel()
          ? await this.lockIns.status(body.user_id ?? '')
          : { text: OFF }),
      };
    }
    const text = await this.answer(body);
    if (body.channel_id && body.channel_id === publicCommandsChannel()) {
      // Everyone in the commands channel sees it. Other people become plain
      // names (no @), so the people on a leaderboard aren't pinged every time;
      // whoever ran the command keeps their real mention.
      return {
        response_type: 'in_channel',
        text: await this.plainNames(text, body.user_id),
      };
    }
    return { response_type: 'ephemeral', text };
  }

  /**
   * Swaps each <@U…> mention for the person's display name, without an @,
   * except `keep` (the person who ran the command), who stays a mention.
   */
  private async plainNames(text: string, keep?: string): Promise<string> {
    const ids = [
      ...new Set([...text.matchAll(/<@([A-Z0-9]+)>/g)].map((m) => m[1])),
    ].filter((id) => id !== keep);
    if (!ids.length) return text;
    const names = await this.slack.getDisplayNames(ids);
    return text.replace(/<@([A-Z0-9]+)>/g, (full: string, id: string) =>
      id === keep
        ? full
        : // Never fall back to the mention itself: that would ping them.
          (names.get(id) ?? 'someone'),
    );
  }

  private async answer(body: SlashCommandBody): Promise<string> {
    const callerId = body.user_id ?? '';
    const [sub = '', ...rest] = (body.text ?? '').trim().split(/\s+/);
    const arg = rest.join(' ');
    const lowerArg = arg.toLowerCase();
    const mention = arg.match(/^<@([A-Z0-9]+)(?:\|[^>]*)?>$/i);
    const target = mention ? mention[1].toUpperCase() : null;

    switch (sub.toLowerCase()) {
      case 'time':
        if (!huddleChannel()) return OFF;
        if (!arg) return await this.personText(callerId, callerId);
        if (target) return await this.personText(target, callerId);
        break;
      case 'track':
        if (!arg) return await this.lockIns.setTracking(callerId);
        if (lowerArg === 'on' || lowerArg === 'off') {
          return await this.lockIns.setTracking(callerId, lowerArg);
        }
        break;
      case 'yap':
        if (!yapChannel()) return OFF;
        if (!arg) return await this.yapText(callerId, callerId);
        if (target) return await this.yapText(target, callerId);
        break;
      case 'fish':
        if (!arg) {
          const fish = await this.fish.balance(callerId);
          const gold = await this.fish.goldBalance(callerId);
          return `<@${callerId}> you have *${fishCount(fish)}* :fish: and *${gold.toLocaleString('en-US')} gold fish* :tropical_fish:`;
        }
        break;
      case 'gamble':
        if (/^[1-9]\d{0,8}$/.test(arg)) {
          return await this.gambleText(callerId, Number(arg));
        }
        break;
      case 'all':
      case 'week': {
        const days = sub.toLowerCase() === 'week' ? 7 : null;
        if (!arg) {
          if (!huddleChannel()) return OFF;
          return await this.leaderboardText(callerId, days);
        }
        if (lowerArg === 'yap') {
          if (!yapChannel()) return OFF;
          return await this.yapBoardText(callerId, days);
        }
        break;
      }
      case 'leaderboard':
      case 'top':
        if (!huddleChannel()) return OFF;
        if (!arg) return await this.leaderboardText(callerId, null);
        if (lowerArg === 'week') {
          return await this.leaderboardText(callerId, 7);
        }
        break;
    }

    return [
      '*/taiyaki* — time in the taiyaki huddle and messages in the channel',
      '`/taiyaki time` your huddle hours and heatmap',
      '`/taiyaki time @someone` their huddle hours',
      '`/taiyaki all` / `/taiyaki week` huddle leaderboards',
      '`/taiyaki yap` your message count and heatmap',
      '`/taiyaki yap @someone` their message count',
      '`/taiyaki all yap` / `/taiyaki week yap` yap leaderboards',
      "`/taiyaki track` turn shoku!'s lock-in messages off (or back on)",
      '`/taiyaki fish` how many fish and gold fish you have',
      '`/taiyaki gamble 3` bet fish on a die: 4, 5 or 6 wins that many, 1, 2 or 3 loses them',
      '`/lock in` see whether you are locked in, and change it',
    ].join('\n');
  }

  private async gambleText(callerId: string, bet: number) {
    const result = await this.fish.gamble(callerId, bet);
    if (!result) {
      const fish = await this.fish.balance(callerId);
      const have = fish ? 'you only have' : 'you have';
      return `<@${callerId}> ${have} ${fishCount(fish)}, so you can't bet ${bet}.`;
    }
    const outcome = result.won
      ? `you won ${fishCount(bet)}!`
      : `you lost ${fishCount(bet)}.`;
    return `<@${callerId}> :game_die: rolled a *${result.roll}*. ${outcome} you have ${fishCount(result.balance)} now.`;
  }

  private async leaderboardText(callerId: string, days: number | null) {
    const since = sinceFromDays(days);
    const board = this.stats.leaderboard(
      await this.stats.sessions(since),
      since,
    );
    // days is only ever 7 (week) or null (all time).
    const title = days
      ? 'weekly huddle leaderboard!'
      : 'all time huddle leaderboard!';

    if (board.length === 0) {
      return `*${title}*\nnobody's been in the huddle yet.`;
    }

    const lines = board
      .slice(0, LEADERBOARD_SIZE)
      .map(
        (r, i) =>
          `${medal(i)} <@${r.slackUserId}> — ${formatDuration(r.seconds)}`,
      );

    const myRank = board.findIndex((r) => r.slackUserId === callerId);
    const footer =
      myRank >= LEADERBOARD_SIZE
        ? `\nyou're #${myRank + 1} with ${formatDuration(board[myRank].seconds)}.`
        : myRank === -1
          ? "\nyou haven't been in the huddle yet."
          : '';

    return `*${title}*\n${lines.join('\n')}${footer}`;
  }

  private async yapBoardText(callerId: string, days: number | null) {
    const board = await this.yap.leaderboard(sinceFromDays(days));
    const title = days
      ? 'weekly yap leaderboard!'
      : 'all time yap leaderboard!';

    if (board.length === 0) return `*${title}*\nnobody's yapped yet.`;

    const lines = board
      .slice(0, LEADERBOARD_SIZE)
      .map((r, i) => `${medal(i)} <@${r.slackUserId}> — ${messages(r.count)}`);

    const myRank = board.findIndex((r) => r.slackUserId === callerId);
    const footer =
      myRank >= LEADERBOARD_SIZE
        ? `\nyou're #${myRank + 1} with ${messages(board[myRank].count)}.`
        : myRank === -1
          ? "\nyou haven't yapped yet."
          : '';

    return `*${title}*\n${lines.join('\n')}${footer}`;
  }

  private async personText(slackUserId: string, callerId: string) {
    const self = slackUserId === callerId;
    const all = await this.stats.sessions(null);
    const board = this.stats.leaderboard(all, null);
    const rank = board.findIndex((r) => r.slackUserId === slackUserId);
    // Every minute in the huddle, locked in or not.
    const theirs = await this.stats.sessions(null, slackUserId, {
      total: true,
    });
    const weekSince = sinceFromDays(7);
    const total = this.stats.leaderboard(theirs, null)[0]?.seconds ?? 0;
    const totalWeek =
      this.stats.leaderboard(theirs, weekSince)[0]?.seconds ?? 0;

    if (rank === -1 && total === 0) {
      return self
        ? `<@${slackUserId}> you haven't been in the taiyaki huddle yet!`
        : `<@${slackUserId}> hasn't been in the taiyaki huddle yet.`;
    }

    const mine = all.filter((s) => s.slackUserId === slackUserId);
    const week = this.stats.leaderboard(mine, weekSince)[0]?.seconds ?? 0;
    const lockedLine =
      rank === -1
        ? `locked in: *0m* (${self ? "you haven't" : "they haven't"} locked in yet)`
        : `locked in: *${formatDuration(board[rank].seconds)}* all time (#${rank + 1} of ${board.length}) · *${formatDuration(week)}* last 7 days`;

    return [
      self
        ? `<@${slackUserId}> here's your taiyaki huddle time :blorb-stand:`
        : `here's <@${slackUserId}>'s taiyaki huddle time :blorb-stand:`,
      lockedLine,
      `in huddle total: *${formatDuration(total)}* all time · *${formatDuration(totalWeek)}* last 7 days`,
      '',
      `locked in time, in the last ${GRID_WEEKS} weeks:`,
      emojiGrid(bucketSessions(mine, null).daily, hourCell),
      ':sq-gray: none  :sq-beige: under 1h  :sq-blue: 1–3h  :sq-green: 3h+',
    ].join('\n');
  }

  private async yapText(slackUserId: string, callerId: string) {
    const self = slackUserId === callerId;
    const board = await this.yap.leaderboard(null);
    const rank = board.findIndex((r) => r.slackUserId === slackUserId);
    if (rank === -1) {
      return self
        ? `<@${slackUserId}> you haven't yapped in the taiyaki channel yet!`
        : `<@${slackUserId}> hasn't yapped in the taiyaki channel yet.`;
    }

    const week =
      (await this.yap.leaderboard(sinceFromDays(7))).find(
        (r) => r.slackUserId === slackUserId,
      )?.count ?? 0;
    const daily = await this.yap.daily(slackUserId, gridStart());

    return [
      self
        ? `<@${slackUserId}> here's your taiyaki yap count :blorb-stand:`
        : `here's <@${slackUserId}>'s taiyaki yap count :blorb-stand:`,
      `all time: *${messages(board[rank].count)}* (#${rank + 1} of ${board.length}) · last 7 days: *${messages(week)}*`,
      '',
      `in the last ${GRID_WEEKS} weeks:`,
      emojiGrid(daily, yapCell),
      ':sq-gray: none  :sq-beige: under 10  :sq-blue: 10–49  :sq-green: 50+',
    ].join('\n');
  }
}

const OFF = "that isn't switched on yet.";

/** `/lock in` (a `/lock` command in Slack), or `/taiyaki lock in`. */
function isLockCommand({ command, text }: SlashCommandBody) {
  const first = (text ?? '').trim().split(/\s+/)[0].toLowerCase();
  return command === '/lock' || first === 'lock';
}

function medal(i: number) {
  return [':blorb-thumb:', ':blorb-stand:', ':blorb-hi:'][i] ?? `${i + 1}.`;
}

function messages(n: number) {
  return `${n.toLocaleString('en-US')} message${n === 1 ? '' : 's'}`;
}

function fishCount(n: number) {
  return `${n ? n.toLocaleString('en-US') : 'no'} fish`;
}

/** The Monday the heatmap starts on, GRID_WEEKS weeks back (Eastern). */
function gridMonday(): string {
  const today = easternParts(new Date());
  const monday = new Date(`${today.dateKey}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - today.weekday - 7 * (GRID_WEEKS - 1));
  return monday.toISOString().slice(0, 10);
}

/** A moment safely before the heatmap's first day, for queries. */
function gridStart(): Date {
  return new Date(Date.parse(`${gridMonday()}T00:00:00Z`) - 86_400_000);
}

/** One row per week (Mon → Sun), oldest first, days after today left off. */
function emojiGrid(
  daily: Map<string, number>,
  cell: (value: number) => string,
): string {
  const keys = dateKeysBetween(gridMonday(), easternParts(new Date()).dateKey);
  const rows: string[] = [];
  for (let i = 0; i < keys.length; i += 7) {
    const week = keys.slice(i, i + 7);
    const cells = week.map((k) => cell(daily.get(k) ?? 0)).join('');
    const label = new Date(`${week[0]}T12:00:00Z`)
      .toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
      .toLowerCase();
    rows.push(`${cells}  ${label}`);
  }
  return rows.join('\n');
}

function hourCell(seconds: number) {
  if (seconds <= 0) return ':sq-gray:';
  if (seconds < 3600) return ':sq-beige:';
  if (seconds < 3 * 3600) return ':sq-blue:';
  return ':sq-green:';
}

function yapCell(count: number) {
  if (count <= 0) return ':sq-gray:';
  if (count < 10) return ':sq-beige:';
  if (count < 50) return ':sq-blue:';
  return ':sq-green:';
}
