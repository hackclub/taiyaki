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
import { sharedChannels } from './slack-channels.service';
import { SlackLeftService } from './slack-left.service';

interface SlackEventPayload {
  type?: string;
  challenge?: string;
  event?: { type?: string; user?: string; channel?: string };
}

/**
 * Slack Events API endpoint. Subscribe the app to the member_left_channel and
 * member_joined_channel bot events with this URL. Leaving a Taiyaki channel
 * adds a Slack Left row; rejoining it clears that row.
 */
@ApiExcludeController()
@Controller('api/slack/events')
@Public()
@SkipThrottle()
export class SlackEventsController {
  constructor(private left: SlackLeftService) {}

  @Post()
  @HttpCode(200)
  handle(@Req() req: RawBodyRequest<Request>) {
    verifySlackSignature(req);

    const payload = req.body as SlackEventPayload;
    if (payload?.type === 'url_verification') {
      return { challenge: payload.challenge };
    }

    const event = payload?.event;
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
      this.left
        .clearLeave(user, channel)
        .then((n) => {
          if (n)
            console.log(
              '[SlackEvents] rejoined user=%s channel=%s',
              user,
              channel,
            );
        })
        .catch((err) => console.error('[SlackEvents] clearLeave failed:', err));
    }

    return { ok: true };
  }
}
