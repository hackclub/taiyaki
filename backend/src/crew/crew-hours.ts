import { Prisma } from '../../generated/prisma/client';

/** What someone's hours came to at a moment. */
export interface HoursTotal {
  at: Date;
  hours: number;
}

export interface ShipHours {
  /**
   * Hours on ships made by the cutoff: an approved ship counts its approved
   * hours, one still in review the Hackatime hours it was shipped with. So
   * it's also the most those ships can still be approved for.
   */
  shipped: number;
  /** How `shipped` got there, by when each ship was made, oldest first. */
  shippedTotals: HoursTotal[];
  /** Hours approved on ships made by the cutoff, whenever the approval came. */
  approved: number;
  /** How `approved` got there, by when each approval came, oldest first. */
  approvedTotals: HoursTotal[];
  /** Some of the shipped hours are still in review. */
  pending: boolean;
  /**
   * A counted ship was silently rejected (fraud). Admin only: players see it
   * as still in review, like everywhere else (see docs/data-scoping.md).
   */
  hiddenReject: boolean;
  /** `shipped` and `pending` with silent rejects counted as rejected. Admin only. */
  real: { shipped: number; pending: boolean };
}

export interface CrewHours extends ShipHours {
  /** Hackatime hours on the user's linked projects, right now. */
  tracked: number;
}

interface Ship {
  projectId: number;
  hours: number;
  createdAt: Date;
  approved: boolean;
  approvedAt: Date;
  /** Silently rejected. */
  silent: boolean;
}

/**
 * Each user's hours on the ships they made by `cutoff` (a tier's date, or now),
 * leaving out rejected ones. Hours are cumulative per project, so each project
 * counts only its latest ship: one rejected in review falls back to the one
 * before it. Ships made after the cutoff don't count, since their hours include
 * time coded after it.
 */
export async function shipHoursFor(
  prisma: Prisma.TransactionClient,
  userIds: number[],
  cutoff: Date,
): Promise<Map<number, ShipHours>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();

  const rows = await prisma.submission.findMany({
    where: {
      createdAt: { lte: cutoff },
      project: { userId: { in: ids }, deletedAt: null },
      OR: [
        { approvalStatus: 'approved' },
        // one a reviewer has turned down can still be pending for a while
        {
          approvalStatus: 'pending',
          OR: [{ reviewPassed: null }, { reviewPassed: true }],
        },
        { silentReject: true },
      ],
    },
    select: {
      projectId: true,
      approvalStatus: true,
      approvedHours: true,
      hackatimeHours: true,
      silentReject: true,
      createdAt: true,
      finalizedAt: true,
      project: { select: { userId: true } },
    },
  });

  const byUser = new Map(ids.map((id) => [id, [] as Ship[]]));
  for (const s of rows) {
    const approved = s.approvalStatus === 'approved';
    byUser.get(s.project.userId).push({
      projectId: s.projectId,
      hours: (approved ? s.approvedHours : s.hackatimeHours) ?? 0,
      createdAt: s.createdAt,
      approved,
      // a few old approvals have no time of their own
      approvedAt: s.finalizedAt ?? s.createdAt,
      silent: !approved && s.silentReject,
    });
  }
  return new Map([...byUser].map(([id, ships]) => [id, hoursOf(ships)]));
}

function hoursOf(ships: Ship[]): ShipHours {
  const shipped = countUp(ships, (s) => s.createdAt);
  const approved = countUp(
    ships.filter((s) => s.approved),
    (s) => s.approvedAt,
  );
  const real = countUp(
    ships.filter((s) => !s.silent),
    (s) => s.createdAt,
  );
  return {
    shipped: shipped.hours,
    shippedTotals: shipped.totals,
    approved: approved.hours,
    approvedTotals: approved.totals,
    pending: shipped.latest.some((s) => !s.approved),
    hiddenReject: shipped.latest.some((s) => s.silent),
    real: {
      shipped: real.hours,
      pending: real.latest.some((s) => !s.approved),
    },
  };
}

/** Adds up each project's latest ship, taking the ships in the order of `at`. */
function countUp(ships: Ship[], at: (s: Ship) => Date) {
  const latest = new Map<number, Ship>();
  const totals: HoursTotal[] = [];
  const inOrder = [...ships].sort((a, b) => at(a).getTime() - at(b).getTime());
  for (const ship of inOrder) {
    const before = latest.get(ship.projectId);
    if (before && before.createdAt > ship.createdAt) continue;
    latest.set(ship.projectId, ship);
    let hours = 0;
    for (const s of latest.values()) hours += s.hours;
    totals.push({ at: at(ship), hours: round1(hours) });
  }
  return {
    hours: totals.at(-1)?.hours ?? 0,
    totals,
    latest: [...latest.values()],
  };
}

/** When someone's hours first came to `target`; null if they haven't. */
export function reachedAt(totals: HoursTotal[], target: number): Date | null {
  return totals.find((t) => t.hours >= target)?.at ?? null;
}

/** Each user's ship hours as of `cutoff`, and what they've tracked. */
export async function crewHoursFor(
  prisma: Prisma.TransactionClient,
  userIds: number[],
  cutoff: Date,
): Promise<Map<number, CrewHours>> {
  const [ships, projects] = await Promise.all([
    shipHoursFor(prisma, userIds, cutoff),
    prisma.project.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds }, deletedAt: null },
      _sum: { nowHackatimeHours: true },
    }),
  ]);
  const tracked = new Map(
    projects.map((p) => [p.userId, p._sum.nowHackatimeHours ?? 0]),
  );
  return new Map(
    [...ships].map(([id, hours]) => [
      id,
      { ...hours, tracked: round1(tracked.get(id) ?? 0) },
    ]),
  );
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
