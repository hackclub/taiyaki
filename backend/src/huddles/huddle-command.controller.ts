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
 * Slack slash command for huddle time (register it as /huddles with this URL
 * and "Escape channels, users, and links" turned on). Replies are ephemeral,
 * so only the person who ran it sees them.
 *
 *   /huddles            all-time leaderboard
 *   /huddles week       last 7 days
 *   /huddles me         your hours + heatmap
 *   /huddles @someone   their hours + heatmap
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
    const arg = (body.text ?? '').trim();

    if (!huddleChannel()) {
      return reply("Huddle tracking isn't switched on yet.");
    }

    const mention = arg.match(/^<@([A-Z0-9]+)(?:\|[^>]*)?>$/i);
    if (mention) return reply(await this.personText(mention[1].toUpperCase()));

    switch (arg.toLowerCase()) {
      case '':
      case 'top':
      case 'leaderboard':
        return reply(await this.leaderboardText(callerId, null));
      case 'week':
        return reply(await this.leaderboardText(callerId, 7));
      case 'me':
        return reply(await this.personText(callerId));
      default:
        return reply(
          [
            '*/huddles* — time spent in the Taiyaki huddle',
            '`/huddles` all-time leaderboard',
            '`/huddles week` last 7 days',
            '`/huddles me` your hours and heatmap',
            '`/huddles @someone` their hours and heatmap',
          ].join('\n'),
        );
    }
  }

  private async leaderboardText(callerId: string, days: number | null) {
    const since = sinceFromDays(days);
    const board = this.stats.leaderboard(
      await this.stats.sessions(since),
      since,
    );
    const title = days ? `last ${days} days` : 'all time';

    if (board.length === 0) {
      return `*Huddle leaderboard — ${title}*\nNobody's been in the huddle yet.`;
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
        ? `\nYou're #${myRank + 1} with ${formatDuration(board[myRank].seconds)}.`
        : myRank === -1
          ? "\nYou haven't been in the huddle yet."
          : '';

    return `*Huddle leaderboard — ${title}*\n${lines.join('\n')}${footer}`;
  }

  private async personText(slackUserId: string) {
    const all = await this.stats.sessions(null);
    const board = this.stats.leaderboard(all, null);
    const rank = board.findIndex((r) => r.slackUserId === slackUserId);
    if (rank === -1) {
      return `<@${slackUserId}> hasn't been in the huddle yet.`;
    }

    const weekSince = sinceFromDays(7);
    const mine = all.filter((s) => s.slackUserId === slackUserId);
    const week = this.stats.leaderboard(mine, weekSince)[0]?.seconds ?? 0;

    return [
      `*<@${slackUserId}>'s huddle time*`,
      `All time: *${formatDuration(board[rank].seconds)}* (#${rank + 1} of ${board.length}) · Last 7 days: *${formatDuration(week)}*`,
      '',
      `Last ${GRID_WEEKS} weeks, Mon → Sun (Eastern):`,
      emojiGrid(mine),
      '⬛ none  🟫 under 1h  🟧 1–3h  🟩 3h+',
    ].join('\n');
  }
}

function reply(text: string) {
  return { response_type: 'ephemeral', text };
}

function medal(i: number) {
  return (
    [':first_place_medal:', ':second_place_medal:', ':third_place_medal:'][i] ??
    `${i + 1}.`
  );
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
    const label = new Date(`${week[0]}T12:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    rows.push(`${cells}  ${label}`);
  }
  return rows.join('\n');
}

function cell(seconds: number) {
  if (seconds <= 0) return '⬛';
  if (seconds < 3600) return '🟫';
  if (seconds < 3 * 3600) return '🟧';
  return '🟩';
}
