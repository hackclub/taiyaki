import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiQuery } from '@nestjs/swagger';
import { Request } from 'express';
import { PrismaService } from '../prisma.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../auth/enums/role.enum';
import { FishService } from '../yap/fish.service';
import {
  FishBalanceResponse,
  GiveFishDto,
  SendShokuMessageDto,
  ShokuChannelResponse,
  ShokuMessageResponse,
  ShokuPersonResponse,
} from './dto/shoku-message.dto';
import { parseSlackMessageLink } from './slack-link';

/** Slack's error codes, said plainly for the admin page. */
const SLACK_ERRORS: Record<string, string> = {
  not_in_channel:
    "shoku! isn't in that channel. Run /invite @shoku! there first.",
  channel_not_found:
    "Slack can't find that channel, or shoku! can't see it (private channels need an /invite).",
  is_archived: 'That channel is archived.',
  msg_too_long: 'That message is too long for Slack.',
  thread_not_found: "Slack can't find that thread.",
  restricted_action: "Slack doesn't let shoku! post in that channel.",
  rate_limited: 'Slack is rate limiting shoku!. Try again in a minute.',
};

/**
 * Lets admins post in Slack as shoku! (the bot) from /admin/shoku. Every send
 * is logged with the admin's user ID.
 */
@Controller('api/admin/shoku')
@UseGuards(RolesGuard)
@Roles(Role.Admin)
export class ShokuAdminController {
  private readonly logger = new Logger(ShokuAdminController.name);

  constructor(
    private prisma: PrismaService,
    private fish: FishService,
  ) {}

  /** Channels shoku! is a member of, so it can post there. */
  @Get('channels')
  @ApiOkResponse({ type: [ShokuChannelResponse] })
  async channels(): Promise<ShokuChannelResponse[]> {
    const channels: ShokuChannelResponse[] = [];
    let cursor = '';
    do {
      const params = new URLSearchParams({
        types: 'public_channel,private_channel',
        exclude_archived: 'true',
        limit: '200',
      });
      if (cursor) params.set('cursor', cursor);
      const data = await this.slack<{
        channels?: { id: string; name: string; is_private?: boolean }[];
        response_metadata?: { next_cursor?: string };
      }>('GET', `users.conversations?${params.toString()}`);
      for (const c of data.channels ?? []) {
        channels.push({
          id: c.id,
          name: c.name,
          isPrivate: !!c.is_private,
          isDefault: c.id === process.env.SLACK_QOTD_CHANNEL,
        });
      }
      cursor = data.response_metadata?.next_cursor ?? '';
    } while (cursor);
    return channels.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Taiyaki users with a Slack account whose name or Slack username matches
   * `q`, for the @mention picker. Up to 8, closest first.
   */
  @Get('people')
  @ApiQuery({ name: 'q', required: true })
  @ApiOkResponse({ type: [ShokuPersonResponse] })
  async people(@Query('q') q: string): Promise<ShokuPersonResponse[]> {
    const term = (q ?? '').trim().replace(/^@/, '').slice(0, 50);
    if (!term) return [];

    const users = await this.prisma.user.findMany({
      where: {
        slackUserId: { not: null },
        OR: [
          { firstName: { contains: term, mode: 'insensitive' } },
          { lastName: { contains: term, mode: 'insensitive' } },
          { slackUsername: { contains: term, mode: 'insensitive' } },
        ],
      },
      select: {
        slackUserId: true,
        firstName: true,
        lastName: true,
        slackUsername: true,
      },
      take: 25,
    });

    // Names that start with what was typed go first.
    const lower = term.toLowerCase();
    const starts = (s: string | null) => !!s?.toLowerCase().startsWith(lower);
    return users
      .map((u) => ({
        slackUserId: u.slackUserId,
        name: `${u.firstName} ${u.lastName ?? ''}`.trim(),
        slackUsername: u.slackUsername ?? null,
        rank:
          starts(u.slackUsername) || starts(u.firstName)
            ? 0
            : starts(u.lastName)
              ? 1
              : 2,
      }))
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
      .slice(0, 8)
      .map(({ rank: _rank, ...person }) => person);
  }

  /** Adds fish or gold fish to someone's balance. Nothing is posted in Slack. */
  @Post('fish')
  @HttpCode(200)
  @ApiOkResponse({ type: FishBalanceResponse })
  async giveFish(
    @Req() req: Request,
    @Body() dto: GiveFishDto,
  ): Promise<FishBalanceResponse> {
    const balance = await this.fish.give(
      dto.slackUserId,
      dto.amount,
      !!dto.gold,
    );
    this.logger.log(
      `User ${req.user?.userId} gave ${dto.amount} ${dto.gold ? 'gold fish' : 'fish'} to ${dto.slackUserId}`,
    );
    return balance;
  }

  /** Posts `text` as shoku!, in a channel or in a message's thread. */
  @Post('messages')
  @HttpCode(200)
  @ApiOkResponse({ type: ShokuMessageResponse })
  async send(
    @Req() req: Request,
    @Body() dto: SendShokuMessageDto,
  ): Promise<ShokuMessageResponse> {
    const text = dto.text.trim();
    if (!text) throw new BadRequestException('Write a message first.');

    let channel = dto.channel;
    let threadTs: string | undefined;
    if (dto.threadUrl?.trim()) {
      const link = parseSlackMessageLink(dto.threadUrl);
      if (!link) {
        throw new BadRequestException(
          "That isn't a Slack message link. Use Copy link on the message.",
        );
      }
      channel = link.channel;
      threadTs = link.threadTs;
    }
    if (!channel) throw new BadRequestException('Pick a channel.');

    const posted = await this.slack<{ channel: string; ts: string }>(
      'POST',
      'chat.postMessage',
      {
        channel,
        text,
        ...(threadTs ? { thread_ts: threadTs } : {}),
        ...(threadTs && dto.broadcast ? { reply_broadcast: true } : {}),
        ...(dto.unfurl ? {} : { unfurl_links: false, unfurl_media: false }),
      },
    );

    this.logger.log(
      `User ${req.user?.userId} posted as shoku! in ${channel}${threadTs ? ` (thread ${threadTs})` : ''}: ${posted.ts}`,
    );

    let permalink: string | null = null;
    try {
      const params = new URLSearchParams({
        channel: posted.channel,
        message_ts: posted.ts,
      });
      const link = await this.slack<{ permalink?: string }>(
        'GET',
        `chat.getPermalink?${params.toString()}`,
      );
      permalink = link.permalink ?? null;
    } catch {
      // Sent fine; just no link to show.
    }

    return { channel: posted.channel, ts: posted.ts, permalink };
  }

  private async slack<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const token = process.env.SLACK_BOT_TOKEN;
    if (!token) {
      throw new ServiceUnavailableException('SLACK_BOT_TOKEN is not set.');
    }

    let data: T & { ok: boolean; error?: string };
    try {
      const response = await fetch(`https://slack.com/api/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body
            ? { 'Content-Type': 'application/json; charset=utf-8' }
            : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      data = (await response.json()) as T & { ok: boolean; error?: string };
    } catch (err) {
      this.logger.warn(`${path.split('?')[0]} threw: ${String(err)}`);
      throw new ServiceUnavailableException("Couldn't reach Slack.");
    }
    if (!data.ok) {
      this.logger.warn(`${path.split('?')[0]} failed: ${data.error}`);
      throw new BadRequestException(
        SLACK_ERRORS[data.error ?? ''] ?? `Slack said: ${data.error}`,
      );
    }
    return data;
  }
}
