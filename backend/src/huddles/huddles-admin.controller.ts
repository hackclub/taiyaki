import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
  DefaultValuePipe,
  BadRequestException,
} from '@nestjs/common';
import { ApiOkResponse, ApiQuery } from '@nestjs/swagger';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { HuddleStatsService, sinceFromDays } from './huddle-stats.service';
import {
  STALE_MS,
  huddleChannel,
  sessionEnd,
  sessionSeconds,
} from './huddle-time';
import {
  HuddleOverviewResponse,
  HuddleUserStatsResponse,
} from './dto/huddle-stats-response.dto';

const LEADERBOARD_LIMIT = 100;

@Controller('api/admin/huddles')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class HuddlesAdminController {
  constructor(private stats: HuddleStatsService) {}

  /** Leaderboard, heatmaps and who's in the huddle right now. */
  @Get()
  @ApiQuery({
    name: 'days',
    required: false,
    description: 'Rolling window; 0 or omitted is all time',
  })
  @ApiOkResponse({ type: HuddleOverviewResponse })
  async overview(
    @Query('days', new DefaultValuePipe(0), ParseIntPipe) days: number,
  ): Promise<HuddleOverviewResponse> {
    const since = sinceFromDays(days);
    const [sessions, live] = await Promise.all([
      this.stats.sessions(since),
      this.stats.live(),
    ]);
    const board = this.stats.leaderboard(sessions, since);
    const top = board.slice(0, LEADERBOARD_LIMIT);
    const people = await this.stats.people([
      ...top.map((r) => r.slackUserId),
      ...live.map((l) => l.slackUserId),
    ]);
    const heat = this.stats.heatmaps(sessions, since);

    return {
      trackingEnabled: !!huddleChannel() && !!process.env.SLACK_BOT_TOKEN,
      channelId: huddleChannel(),
      days: days > 0 ? days : null,
      totalSeconds: heat.totalSeconds,
      participantCount: board.length,
      sessionCount: sessions.length,
      live: live.map((l) => ({
        ...people.get(l.slackUserId),
        joinedAt: l.joinedAt,
      })),
      leaderboard: top.map((r, i) => ({
        ...people.get(r.slackUserId),
        rank: i + 1,
        seconds: r.seconds,
        sessions: r.sessions,
        lastSeenAt: r.lastSeenAt,
      })),
      daily: heat.daily,
      hourOfWeek: heat.hourOfWeek,
    };
  }

  /** One person's hours, heatmaps and recent sessions. */
  @Get('users/:slackUserId')
  @ApiQuery({ name: 'days', required: false })
  @ApiOkResponse({ type: HuddleUserStatsResponse })
  async user(
    @Param('slackUserId') slackUserId: string,
    @Query('days', new DefaultValuePipe(0), ParseIntPipe) days: number,
  ): Promise<HuddleUserStatsResponse> {
    if (!/^[A-Z0-9]+$/.test(slackUserId)) {
      throw new BadRequestException('Invalid Slack user ID');
    }
    const since = sinceFromDays(days);
    const all = await this.stats.sessions(since);
    const board = this.stats.leaderboard(all, since);
    const mine = all.filter((s) => s.slackUserId === slackUserId);
    const rankIndex = board.findIndex((r) => r.slackUserId === slackUserId);
    const heat = this.stats.heatmaps(mine, since);
    const person = (await this.stats.people([slackUserId])).get(slackUserId);
    const staleBefore = Date.now() - STALE_MS;
    const everything = await this.stats.sessions(since, slackUserId, {
      total: true,
    });
    const inHuddle = this.stats.leaderboard(everything, since)[0]?.seconds ?? 0;

    return {
      ...person,
      days: days > 0 ? days : null,
      totalSeconds: heat.totalSeconds,
      inHuddleSeconds: inHuddle,
      sessionCount: mine.length,
      rank: rankIndex === -1 ? null : rankIndex + 1,
      daily: heat.daily,
      hourOfWeek: heat.hourOfWeek,
      recentSessions: mine
        .slice(-50)
        .reverse()
        .map((s) => ({
          joinedAt: s.joinedAt,
          endedAt: sessionEnd(s),
          seconds: sessionSeconds(s, since),
          live: !s.leftAt && s.lastSeenAt.getTime() >= staleBefore,
        })),
    };
  }
}
