import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';

export interface CrewHours {
  /** Hackatime hours on the user's linked projects, right now. */
  tracked: number;
  /**
   * Hours on ships made by the cutoff: an approved ship counts its approved
   * hours, one still in review the Hackatime hours it was shipped with.
   */
  shipped: number;
  /** Approved hours on ships made by the cutoff. */
  approved: number;
  /** Some of the shipped hours are still in review. */
  pending: boolean;
  /**
   * A counted ship was silently rejected (fraud). Admin only: players see it
   * as still in review, like everywhere else (see docs/data-scoping.md).
   */
  hiddenReject: boolean;
}

const EMPTY: CrewHours = {
  tracked: 0,
  shipped: 0,
  approved: 0,
  pending: false,
  hiddenReject: false,
};

/**
 * Each user's hours as of `cutoff` (a tier's date, or now): how close they are
 * to affording the ticket. Whether a crew makes it depends on the ticket
 * itself (crew-tickets.ts), not on these. Hours are
 * cumulative per project, so each project counts its latest ship made by the
 * cutoff: the latest one not rejected for "shipped", the latest approved one
 * for "approved". A ship rejected in review falls back to the one before it.
 * Ships made after the cutoff don't count, even once approved, since their
 * hours include time coded after it.
 */
export async function crewHoursFor(
  prisma: PrismaService,
  userIds: number[],
  cutoff: Date,
): Promise<Map<number, CrewHours>> {
  const result = new Map<number, CrewHours>();
  const ids = [...new Set(userIds)];
  for (const id of ids) result.set(id, { ...EMPTY });
  if (ids.length === 0) return result;

  const rows = await prisma.$queryRaw<
    Array<{
      user_id: number;
      tracked: number | null;
      shipped: number | null;
      approved: number | null;
      pending: boolean | null;
      hidden: boolean | null;
    }>
  >`
    SELECT
      p.user_id,
      SUM(COALESCE(p.now_hackatime_hours, 0)) AS tracked,
      SUM(COALESCE(latest.hours, 0)) AS shipped,
      SUM(COALESCE(appr.approved_hours, 0)) AS approved,
      BOOL_OR(COALESCE(latest.pending, FALSE)) AS pending,
      BOOL_OR(COALESCE(latest.silent, FALSE)) AS hidden
    FROM projects p
    LEFT JOIN LATERAL (
      SELECT
        CASE WHEN s.approval_status = 'approved'
          THEN COALESCE(s.approved_hours, 0)
          ELSE COALESCE(s.hackatime_hours, 0)
        END AS hours,
        s.approval_status <> 'approved' AS pending,
        s.silent_reject AS silent
      FROM submissions s
      WHERE s.project_id = p.project_id
        AND s.created_at <= ${cutoff}
        AND (
          (s.approval_status IN ('approved', 'pending')
            AND s.review_passed IS DISTINCT FROM FALSE)
          OR s.silent_reject = TRUE
        )
      ORDER BY s.created_at DESC
      LIMIT 1
    ) latest ON TRUE
    LEFT JOIN LATERAL (
      SELECT s.approved_hours
      FROM submissions s
      WHERE s.project_id = p.project_id
        AND s.created_at <= ${cutoff}
        AND s.approval_status = 'approved'
      ORDER BY s.created_at DESC
      LIMIT 1
    ) appr ON TRUE
    WHERE p.user_id IN (${Prisma.join(ids)})
      AND p.deleted_at IS NULL
    GROUP BY p.user_id
  `;

  for (const r of rows) {
    result.set(r.user_id, {
      tracked: round1(Number(r.tracked ?? 0)),
      shipped: round1(Number(r.shipped ?? 0)),
      approved: round1(Number(r.approved ?? 0)),
      pending: !!r.pending,
      hiddenReject: !!r.hidden,
    });
  }
  return result;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
