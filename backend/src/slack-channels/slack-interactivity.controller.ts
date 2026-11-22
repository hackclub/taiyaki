import {
  BadRequestException,
  Controller,
  Post,
  RawBodyRequest,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { Public } from '../auth/public.decorator';
import { verifySlackSignature } from './slack-signature';
import { HuddleLockInService } from '../huddles/huddle-lock-in.service';
import {
  REMOVE_ACTION_ID,
  SlackChannelsService,
} from './slack-channels.service';

interface SlackBlockAction {
  action_id?: string;
  value?: string;
}

interface SlackInteractivityPayload {
  type?: string;
  user?: { id?: string };
  actions?: SlackBlockAction[];
  response_url?: string;
  /** Present when the button was on an ephemeral message. */
  container?: { is_ephemeral?: boolean };
}

@Controller('api/slack/interactivity')
@Public()
export class SlackInteractivityController {
  constructor(
    private channels: SlackChannelsService,
    private lockIns: HuddleLockInService,
  ) {}

  @Post()
  async handle(@Req() req: RawBodyRequest<Request>) {
    verifySlackSignature(req);

    const body = req.body as Record<string, string> | undefined;
    const raw = body?.payload;
    if (!raw) {
      throw new BadRequestException('Missing payload');
    }

    let payload: SlackInteractivityPayload;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Invalid payload JSON');
    }

    if (payload.type !== 'block_actions') {
      return { ok: true };
    }

    const action = payload.actions?.[0];
    const slackUserId = payload.user?.id;

    if (!action || !slackUserId) {
      return { ok: true };
    }

    // Huddle lock-in buttons: "lock in", "just chilling", "still locked in!".
    const lockInReply = action.value
      ? await this.lockIns.onAction(action.action_id, action.value, slackUserId)
      : null;
    if (lockInReply !== null) {
      const responseUrl = this.slackResponseUrl(payload.response_url);
      if (responseUrl) {
        await fetch(responseUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            response_type: 'ephemeral',
            // The private join prompt is swapped for the answer; the public
            // check-in stays for everyone else, with a private reply.
            replace_original: !!payload.container?.is_ephemeral,
            text: lockInReply,
          }),
        });
      }
      return { ok: true };
    }

    if (action.action_id === REMOVE_ACTION_ID) {
      const result = await this.channels.removeUserFromAllChannels(slackUserId);

      // Leave the original DM intact in every case. Show a small ephemeral
      // ack for each outcome.
      const followUp =
        result.errors > 0 && result.removed === 0
          ? "couldn't leave the channels — try again later."
          : result.removed === 0
            ? 'already left!'
            : 'removed ya!';

      // response_url comes from the (signed) payload, but only ever post back
      // to Slack's own webhook host.
      const responseUrl = this.slackResponseUrl(payload.response_url);
      if (responseUrl) {
        await fetch(responseUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            response_type: 'ephemeral',
            replace_original: false,
            text: followUp,
          }),
        });
      }

      return { ok: true };
    }

    return { ok: true };
  }

  /**
   * Slack response URLs look like
   * https://hooks.slack.com/actions/T0123/456789/abcDEF. Rebuild the URL from
   * just those three checked parts so nothing in it can point elsewhere.
   */
  private slackResponseUrl(raw: string | undefined): string | null {
    const pattern =
      /^https:\/\/hooks\.slack\.com\/actions\/[A-Za-z0-9]+\/[0-9]+\/[A-Za-z0-9]+$/;
    if (typeof raw !== 'string' || !pattern.test(raw)) return null;
    const [team, id, token] = raw
      .slice('https://hooks.slack.com/actions/'.length)
      .split('/')
      .map((part) => encodeURIComponent(part));
    return `https://hooks.slack.com/actions/${team}/${id}/${token}`;
  }
}
