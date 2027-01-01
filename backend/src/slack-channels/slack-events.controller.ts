import {
  Controller,
  HttpCode,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { verifySlackSignature } from './slack-signature';
import { SlackChannelsService, sharedChannels } from './slack-channels.service';
import { SlackLeftService } from './slack-left.service';
import { SlackService } from '../slack/slack.service';
import { SlackMessageEvent, YapService } from '../yap/yap.service';
import { HuddleLockInService } from '../huddles/huddle-lock-in.service';

interface SlackEventPayload {
  type?: string;
  challenge?: string;
  event?: SlackMessageEvent & { inviter?: string };
}

/**
 * Slack Events API endpoint. Subscribe the app to the member_left_channel,
 * member_joined_channel and message.channels bot events with this URL.
 * - Messages in the yap channel are counted for /taiyaki yap (yap/).
 * - Leaving a Taiyaki channel adds a Slack Left row.
 * - Joining one clears that channel's Slack Left row and adds the person to
 *   the other Taiyaki channels they're missing (except ones they've left).
 *   Joins caused by the bot's own invites are skipped, so this never loops.
 */
@ApiExcludeController()
@Controller('api/slack/events')
@Public()
@SkipThrottle()
export class SlackEventsController {
  constructor(
    private left: SlackLeftService,
    private channels: SlackChannelsService,
    private slack: SlackService,
    private yap: YapService,
    private lockIns: HuddleLockInService,
  ) {}

  private async onJoin(user: string, channel: string, inviter?: string) {
    const cleared = await this.left.clearLeave(user, channel);
    if (cleared) {
      console.log('[SlackEvents] rejoined user=%s channel=%s', user, channel);
    }
    const botId = await this.slack.getBotUserId();
    if (botId && (inviter === botId || user === botId)) return;
    await this.channels.syncUser(user);
  }

  @Post()
  @HttpCode(200)
  handle(@Req() req: RawBodyRequest<Request>) {
    verifySlackSignature(req);

    const payload = req.body as SlackEventPayload;
    if (payload?.type === 'url_verification') {
      return { challenge: payload.challenge };
    }

    const event = payload?.event;
    if (payload?.type === 'event_callback' && event?.type === 'message') {
      this.yap
        .onEvent(event)
        .catch((err) => console.error('[SlackEvents] yap failed:', err));
      // "@shoku i'm back!" in the huddle channel restarts lock-in counting,
      // and any message there (or in an activity channel) from someone
      // locked in counts as still being here. The service picks the channels.
      this.lockIns
        .onMessage(event)
        .catch((err) => console.error('[SlackEvents] lock-in failed:', err));
      return { ok: true };
    }
    if (
      payload?.type !== 'event_callback' ||
      !event?.user ||
      !event.channel ||
      !sharedChannels().includes(event.channel)
    ) {
      return { ok: true };
    }

    // Slack wants an answer within 3 seconds, so do the Airtable work after
    // replying. Both handlers are safe to repeat if Slack retries.
    const { user, channel } = event;
    if (event.type === 'member_left_channel') {
      this.left
        .recordLeave(user, channel)
        .then(() =>
          console.log('[SlackEvents] left user=%s channel=%s', user, channel),
        )
        .catch((err) =>
          console.error('[SlackEvents] recordLeave failed:', err),
        );
    } else if (event.type === 'member_joined_channel') {
      this.onJoin(user, channel, event.inviter).catch((err) =>
        console.error('[SlackEvents] join handling failed:', err),
      );
    }

    return { ok: true };
  }
}
