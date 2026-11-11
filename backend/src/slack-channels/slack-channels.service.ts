import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { SlackLeftService } from './slack-left.service';

// The Taiyaki channels every player should be in, as comma-separated Slack
// channel IDs in SLACK_CHANNEL_IDS (the same setting the RSVP site's bot uses).
// Unset means no channel invites at all, rather than guessing.
export function sharedChannels(): string[] {
  return (process.env.SLACK_CHANNEL_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

// Kept as-is so "Leave channels" buttons on DMs already sent keep working.
export const REMOVE_ACTION_ID = 'horizons_remove_from_channels';

@Injectable()
export class SlackChannelsService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
    private left: SlackLeftService,
  ) {}

  async inviteSingleUser(userId: number): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { slackUserId: true },
    });

    if (!user?.slackUserId) return;

    await this.processUser(user.slackUserId);
  }

  private async processUser(slackUserId: string): Promise<{
    invited: number;
    skipped: boolean;
    errors: number;
  }> {
    const targetChannels = sharedChannels();
    if (targetChannels.length === 0) {
      console.log(
        `[SlackChannels] user=${slackUserId} skipped (SLACK_CHANNEL_IDS not set)`,
      );
      return { invited: 0, skipped: true, errors: 0 };
    }

    // If the user is already in ANY of the target channels, assume they've
    // been through this flow before (or joined manually) and skip entirely.
    const existing = await this.slack.getUserChannels(slackUserId);
    const alreadyIn = targetChannels.filter((id) => existing.has(id));

    if (alreadyIn.length > 0) {
      console.log(
        `[SlackChannels] user=${slackUserId} skipped (alreadyIn=${alreadyIn.length}/${targetChannels.length})`,
      );
      return { invited: 0, skipped: true, errors: 0 };
    }

    // Never put someone back into a channel they chose to leave (Slack Left
    // table). If Airtable can't be read, skip this run rather than risk it.
    let left: Set<string>;
    try {
      left = await this.left.leftChannelIds(slackUserId, targetChannels);
    } catch (err) {
      console.error(
        `[SlackChannels] user=${slackUserId} skipped (couldn't read Slack Left):`,
        err,
      );
      return { invited: 0, skipped: true, errors: 1 };
    }

    let errors = 0;
    let invited = 0;
    for (const channelId of targetChannels) {
      if (left.has(channelId)) continue;

      const result = await this.slack.inviteUserToChannel(
        slackUserId,
        channelId,
      );

      if (!result.success) {
        errors += 1;
        console.warn(
          `[SlackChannels] Invite failed user=${slackUserId} channel=${channelId} error=${result.error}`,
        );
        continue;
      }

      if (!result.alreadyInChannel) {
        invited += 1;
      }

      await sleep(1200);
    }

    console.log(
      `[SlackChannels] user=${slackUserId} invited=${invited}/${targetChannels.length}`,
    );

    return {
      invited,
      skipped: false,
      errors,
    };
  }

  async removeUserFromAllChannels(slackUserId: string): Promise<{
    removed: number;
    notIn: number;
    errors: number;
  }> {
    const channels = sharedChannels();

    let removed = 0;
    let notIn = 0;
    let errors = 0;

    for (const channelId of channels) {
      const result = await this.slack.removeUserFromChannel(
        slackUserId,
        channelId,
      );
      if (!result.success) {
        errors += 1;
        console.warn(
          `[SlackChannels] Kick failed user=${slackUserId} channel=${channelId} error=${result.error}`,
        );
        continue;
      }
      if (result.notInChannel) {
        notIn += 1;
      } else {
        removed += 1;
      }
    }

    return { removed, notIn, errors };
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
