import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';

/** On average, one counted message in this many catches a fish. */
export const FISH_CATCH_ODDS = 50;
/** The same for a gold fish. Gold fish are counted apart and can't be bet. */
export const GOLD_FISH_CATCH_ODDS = 500;

export interface GambleResult {
  /** The die, 1–6. 4 and up wins the bet. */
  roll: number;
  won: boolean;
  balance: number;
}

/**
 * Fish: a just-for-fun Slack currency. Messages in the yap channel sometimes
 * catch one, and /taiyaki gamble bets them on a die roll.
 */
@Injectable()
export class FishService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  /** Call once per newly counted message. */
  async maybeCatch(slackUserId: string, channelId: string): Promise<void> {
    const gold = randomInt(GOLD_FISH_CATCH_ODDS) === 0;
    if (!gold && randomInt(FISH_CATCH_ODDS) !== 0) return;
    const column = gold ? 'goldFish' : 'fish';
    const row = await this.prisma.fishBalance.upsert({
      where: { slackUserId },
      create: { slackUserId, [column]: 1 },
      update: { [column]: { increment: 1 } },
    });
    const news = gold
      ? `:sparkles: you caught a *gold fish*! :tropical_fish: you have ${row.goldFish} gold fish now.`
      : `you caught a fish! :fishing_pole_and_fish: you have ${row.fish} now.`;
    await this.slack.postToChannel(channelId, `<@${slackUserId}> ${news}`);
  }

  async goldBalance(slackUserId: string): Promise<number> {
    const row = await this.prisma.fishBalance.findUnique({
      where: { slackUserId },
    });
    return row?.goldFish ?? 0;
  }

  async balance(slackUserId: string): Promise<number> {
    const row = await this.prisma.fishBalance.findUnique({
      where: { slackUserId },
    });
    return row?.fish ?? 0;
  }

  /** Bets `bet` fish on one die. null when they don't have that many. */
  async gamble(slackUserId: string, bet: number): Promise<GambleResult | null> {
    const roll = randomInt(1, 7);
    const won = roll >= 4;
    // The balance check and the change are one statement, so two bets sent at
    // once can't spend the same fish.
    const { count } = await this.prisma.fishBalance.updateMany({
      where: { slackUserId, fish: { gte: bet } },
      data: { fish: won ? { increment: bet } : { decrement: bet } },
    });
    if (!count) return null;
    return { roll, won, balance: await this.balance(slackUserId) };
  }
}
