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
import { HuddleStatsService, sinceFromDays } from './huddle-stats.service';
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
}

const LEADERBOARD_SIZE = 10;
const GRID_WEEKS = 6;

/**
 * Slack slash command for huddle time (register it as /taiyaki with this URL
 * and "Escape channels, users, and links" turned on). Replies are ephemeral,
 * so only the person who ran it sees them, and are all lowercase.
 *
 *   /taiyaki time                your hours + heatmap
 *   /taiyaki time @someone       their hours + heatmap
 *   /taiyaki all                 all-time leaderboard
 *   /taiyaki week                last 7 days
 * (`/taiyaki leaderboard [week]`, the old spelling, still works.)
 */
@ApiExcludeController()
@Controller('api/huddles/slack-command')
@Public()
export class HuddleCommandController {
  constructor(private stats: HuddleStatsService) {}

  @Post()
  @HttpCode(200)
  async handle(@Req() req: RawBodyRequest<Request>) {
    verifySlackSignature(req);

    const body = (req.body ?? {}) as SlashCommandBody;
    const callerId = body.user_id ?? '';
    const [sub = '', ...rest] = (body.text ?? '').trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!huddleChannel()) {
      return reply("huddle tracking isn't switched on yet.");
    }

    switch (sub.toLowerCase()) {
      case 'time': {
        if (!arg) return reply(await this.personText(callerId, callerId));
        const mention = arg.match(/^<@([A-Z0-9]+)(?:\|[^>]*)?>$/i);
        if (mention) {
          return reply(
            await this.personText(mention[1].toUpperCase(), callerId),
          );
        }
        break;
      }
      case 'all':
        if (!arg) return reply(await this.leaderboardText(callerId, null));
        break;
      case 'week':
        if (!arg) return reply(await this.leaderboardText(callerId, 7));
        break;
      case 'leaderboard':
      case 'top':
        if (!arg) return reply(await this.leaderboardText(callerId, null));
        if (arg.toLowerCase() === 'week') {
          return reply(await this.leaderboardText(callerId, 7));
        }
        break;
    }

    return reply(
      [
        '*/taiyaki* — time spent in the taiyaki huddle',
        '`/taiyaki time` your hours and heatmap',
        '`/taiyaki time @someone` their hours and heatmap',
        '`/taiyaki all` all-time leaderboard',
        '`/taiyaki week` last 7 days',
      ].join('\n'),
    );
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

  private async personText(slackUserId: string, callerId: string) {
    const self = slackUserId === callerId;
    const all = await this.stats.sessions(null);
    const board = this.stats.leaderboard(all, null);
    const rank = board.findIndex((r) => r.slackUserId === slackUserId);
    if (rank === -1) {
      return self
        ? `<@${slackUserId}> you haven't been in the taiyaki huddle yet!`
        : `<@${slackUserId}> hasn't been in the taiyaki huddle yet.`;
    }

    const weekSince = sinceFromDays(7);
    const mine = all.filter((s) => s.slackUserId === slackUserId);
    const week = this.stats.leaderboard(mine, weekSince)[0]?.seconds ?? 0;

    return [
      self
        ? `<@${slackUserId}> here's your taiyaki huddle time :blorb-stand:`
        : `here's <@${slackUserId}>'s taiyaki huddle time :blorb-stand:`,
      `all time: *${formatDuration(board[rank].seconds)}* (#${rank + 1} of ${board.length}) · last 7 days: *${formatDuration(week)}*`,
      '',
      `in the last ${GRID_WEEKS} weeks:`,
      emojiGrid(mine),
      ':sq-gray: none  :sq-beige: under 1h  :sq-blue: 1–3h  :sq-green: 3h+',
    ].join('\n');
  }
}

function reply(text: string) {
  return { response_type: 'ephemeral', text };
}

function medal(i: number) {
  return [':blorb-thumb:', ':blorb-stand:', ':blorb-hi:'][i] ?? `${i + 1}.`;
}

/** One row per week (Mon → Sun), oldest first, days after today left off. */
function emojiGrid(sessions: Parameters<typeof bucketSessions>[0]): string {
  const { daily } = bucketSessions(sessions, null);
  const today = easternParts(new Date());
  const todayDate = new Date(`${today.dateKey}T12:00:00Z`);
  const monday = new Date(todayDate);
  monday.setUTCDate(monday.getUTCDate() - today.weekday - 7 * (GRID_WEEKS - 1));

  const keys = dateKeysBetween(
    monday.toISOString().slice(0, 10),
    today.dateKey,
  );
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

function cell(seconds: number) {
  if (seconds <= 0) return ':sq-gray:';
  if (seconds < 3600) return ':sq-beige:';
  if (seconds < 3 * 3600) return ':sq-blue:';
  return ':sq-green:';
}
