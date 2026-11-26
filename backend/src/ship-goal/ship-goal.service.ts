import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { slackAvatarUrl } from '../user/avatar';
import { ShipGoalResponse } from './dto/ship-goal-response.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The water balloon challenge. Daamin posted in #taiyaki at Slack ts
 * 1795541477.287129 (2026-11-24 17:31:17 UTC): "if you guys ship 500 hours in
 * the next 7 days, the @taiyaki-core team will be water ballooned". The goal
 * people see is 500 hours shipped; a ship that gets rejected drops back out.
 */
const STARTS_AT = new Date(1795541477287);

export const SHIP_GOAL = {
  title: 'Water balloon the org team',
  startsAt: STARTS_AT,
  endsAt: new Date(STARTS_AT.getTime() + 7 * DAY_MS),
  targetHours: 500,
  messageUrl:
    'https://hackclub.slack.com/archives/C0BSEPMAA5U/p1795541477287129?thread_ts=1795539243.279989&cid=C0BSEPMAA5U',
  // the org team (the @taiyaki-core Slack group)
  team: [
    { name: 'Daamin', slackId: 'U07GLQY6UN4' },
    { name: 'yessa', slackId: 'U0810GB0HE3' },
    { name: 'Julia', slackId: 'U0943NG73PA' },
    { name: 'Selena', slackId: 'U06U1CBK589' },
  ],
} as const;

// Every dashboard polls this, so the aggregate is cached briefly.
const PROGRESS_TTL_MS = 60 * 1000;

type Progress = Pick<ShipGoalResponse, 'shippedHours' | 'ships'>;

@Injectable()
export class ShipGoalService {
  private progressCache: { at: number; value: Progress } | null = null;
  private progressInFlight: Promise<Progress> | null = null;

  constructor(private prisma: PrismaService) {}

  async getShipGoal(): Promise<ShipGoalResponse> {
    const progress = await this.getProgress();

    return {
      title: SHIP_GOAL.title,
      startsAt: SHIP_GOAL.startsAt.toISOString(),
      endsAt: SHIP_GOAL.endsAt.toISOString(),
      targetHours: SHIP_GOAL.targetHours,
      messageUrl: SHIP_GOAL.messageUrl,
      ...progress,
      members: SHIP_GOAL.team.map((m) => ({
        name: m.name,
        slackId: m.slackId,
        avatarUrl: slackAvatarUrl(m.slackId),
      })),
    };
  }

  private async getProgress(): Promise<Progress> {
    if (
      this.progressCache &&
      Date.now() - this.progressCache.at < PROGRESS_TTL_MS
    ) {
      return this.progressCache.value;
    }
    if (this.progressInFlight === null) {
      this.progressInFlight = this.computeProgress()
        .then((value) => {
          this.progressCache = { at: Date.now(), value };
          return value;
        })
        .finally(() => {
          this.progressInFlight = null;
        });
    }
    return this.progressInFlight;
  }

  /**
   * Sums ships (submissions) created inside the window that haven't been
   * rejected. An approved ship counts its approved hours; one still waiting
   * on review counts the Hackatime hours it was shipped with. Both are
   * cumulative for the project, so each ship counts only what it adds over the
   * project's previous approved submission. "Previous" uses the same predicate
   * as the reviewer flow: approved, created earlier, latest first.
   */
  private async computeProgress(): Promise<Progress> {
    const rows = await this.prisma.$queryRaw<
      Array<{ shipped_hours: number | null; ships: bigint }>
    >`
      SELECT
        SUM(GREATEST(
          CASE WHEN s.approval_status = 'approved'
            THEN COALESCE(s.approved_hours, 0)
            ELSE COALESCE(s.hackatime_hours, 0)
          END - COALESCE(prior.approved_hours, 0),
          0
        )) AS shipped_hours,
        COUNT(*) AS ships
      FROM submissions s
      JOIN projects p
        ON p.project_id = s.project_id
       AND p.deleted_at IS NULL
      LEFT JOIN LATERAL (
        SELECT s2.approved_hours
        FROM submissions s2
        WHERE s2.project_id = s.project_id
          AND s2.approval_status = 'approved'
          AND s2.created_at < s.created_at
        ORDER BY s2.created_at DESC
        LIMIT 1
      ) prior ON TRUE
      WHERE s.created_at >= ${SHIP_GOAL.startsAt}
        AND s.created_at < ${SHIP_GOAL.endsAt}
        AND s.approval_status IN ('approved', 'pending')
        AND s.silent_reject = FALSE
        AND s.review_passed IS DISTINCT FROM FALSE
    `;

    const row = rows[0];
    return {
      shippedHours: round1(Number(row?.shipped_hours ?? 0)),
      ships: Number(row?.ships ?? 0),
    };
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
