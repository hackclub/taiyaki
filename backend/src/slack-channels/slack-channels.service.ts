import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';

// Channels everyone signed up for Horizons should be in.
export const SHARED_CHANNELS = [
  'C0AGKQ6K476', // chat w/ people going to horizons events
  'C0AF4T2GCTZ', // announcements
  'C0AFLAUT58A', // help
];

export const REMOVE_ACTION_ID = 'horizons_remove_from_channels';

@Injectable()
export class SlackChannelsService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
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
    const targetChannels = [...SHARED_CHANNELS];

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

    let errors = 0;
    let invited = 0;
    for (const channelId of targetChannels) {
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
    const channels = [...SHARED_CHANNELS];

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
