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

    await this.syncUser(user.slackUserId);
  }

  /**
   * Puts someone in every Taiyaki channel they're missing, except channels
   * they've left (Slack Left). Runs when a player finishes onboarding and
   * when anyone joins one of the channels. Safe to repeat.
   */
  async syncUser(slackUserId: string): Promise<{
    invited: number;
    skipped: boolean;
    errors: number;
  }> {
    const targetChannels = sharedChannels();
    if (targetChannels.length === 0) {
      console.log(
        '[SlackChannels] user=%s skipped (SLACK_CHANNEL_IDS not set)',
        slackUserId,
      );
      return { invited: 0, skipped: true, errors: 0 };
    }

    const existing = await this.slack.getUserChannels(slackUserId);
    const missing = targetChannels.filter((id) => !existing.has(id));
    if (missing.length === 0) {
      return { invited: 0, skipped: false, errors: 0 };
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
    for (const channelId of missing) {
      if (left.has(channelId)) continue;

      const result = await this.slack.inviteUserToChannel(
        slackUserId,
        channelId,
      );

      if (!result.success) {
        errors += 1;
        console.warn(
          '[SlackChannels] Invite failed user=%s channel=%s error=%s',
          slackUserId,
          channelId,
          result.error,
        );
        continue;
      }

      if (!result.alreadyInChannel) {
        invited += 1;
      }

      await sleep(1200);
    }

    console.log(
      '[SlackChannels] user=%s invited=%d missing=%d left=%d',
      slackUserId,
      invited,
      missing.length,
      left.size,
    );

    return {
      invited,
      skipped: false,
      errors,
    };
  }

  /**
   * Catches up everyone who should be in the Taiyaki channels: anyone already
   * in at least one of them, plus every platform user with a linked Slack
   * (not banned). Each is invited to the channels they're missing, except
   * the ones listed for them in Slack Left. With apply false nothing changes
   * and the report says what would happen.
   */
  async backfill(apply: boolean) {
    const channels = sharedChannels();
    if (channels.length === 0) {
      throw new Error('SLACK_CHANNEL_IDS is not set');
    }

    const members = new Map<string, Set<string>>();
    const names = new Map<string, string>();
    for (const id of channels) {
      members.set(id, await this.slack.getChannelMembers(id));
      names.set(id, `#${(await this.slack.getChannelName(id)) ?? id}`);
    }

    const inSome = new Set(channels.flatMap((c) => [...members.get(c)!]));
    const platform = await this.prisma.user.findMany({
      where: { slackUserId: { not: null }, banned: false },
      select: { slackUserId: true },
    });
    const platformIds = platform
      .map((u) => u.slackUserId!.trim())
      .filter((id) => /^U[A-Z0-9]+$/.test(id));
    const candidates = new Set([...inSome, ...platformIds]);

    // The bot is a member of every channel it posts in; never "invite" it.
    const botId = await this.slack.getBotUserId();
    if (botId) candidates.delete(botId);

    const left = await this.left.allLeft(channels);

    const perChannel: {
      channel: string;
      members: number;
      toAdd: number;
      skippedLeft: number;
      invited?: number;
      failed?: Record<string, number>;
      error?: string;
    }[] = [];

    for (const channelId of channels) {
      const inChannel = members.get(channelId)!;
      const missing = [...candidates].filter((id) => !inChannel.has(id));
      const skipped = missing.filter((id) =>
        left.byUser.get(id)?.has(channelId),
      );
      const toAdd = missing.filter(
        (id) => !left.byUser.get(id)?.has(channelId),
      );
      const row: (typeof perChannel)[number] = {
        channel: names.get(channelId)!,
        members: inChannel.size,
        toAdd: toAdd.length,
        skippedLeft: skipped.length,
      };

      if (apply && toAdd.length > 0) {
        let invited = 0;
        const failed: Record<string, number> = {};
        for (let i = 0; i < toAdd.length; i += 1000) {
          const chunk = toAdd.slice(i, i + 1000);
          const result = await this.slack.inviteUsersToChannel(
            channelId,
            chunk,
          );
          if (!result.ok && result.failed.length === 0) {
            row.error = result.error;
            break;
          }
          invited += chunk.length - result.failed.length;
          for (const f of result.failed) {
            failed[f.error] = (failed[f.error] ?? 0) + 1;
          }
        }
        row.invited = invited;
        row.failed = failed;
      }
      perChannel.push(row);
    }

    const leftLabels = new Set(channels.map((c) => names.get(c)!));
    return {
      applied: apply,
      inAtLeastOneChannel: inSome.size,
      platformUsersWithSlack: platformIds.length,
      platformUsersInNoChannel: platformIds.filter((id) => !inSome.has(id))
        .length,
      channels: perChannel,
      // everyone on the Slack Left list for these channels (not re-added there)
      leftList: left.rows.filter(
        (r) => leftLabels.has(r.channel) || channels.includes(r.channel),
      ),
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
