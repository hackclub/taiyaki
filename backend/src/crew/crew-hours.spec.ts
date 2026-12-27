import type { Prisma } from '../../generated/prisma/client';
import { crewHoursFor, reachedAt, shipHoursFor } from './crew-hours';

const day = (d: number) => new Date(Date.UTC(2026, 11, d));

interface Ship {
  userId?: number;
  projectId?: number;
  hours: number | null;
  shipped: number;
  /** The day it was approved; null for an old one that never saved it, and left out for one still in review. */
  approved?: number | null;
  silent?: boolean;
}

function fakePrisma(ships: Ship[]) {
  const findMany = jest.fn().mockResolvedValue(
    ships.map((s) => ({
      projectId: s.projectId ?? 1,
      approvalStatus: s.silent
        ? 'rejected'
        : s.approved === undefined
          ? 'pending'
          : 'approved',
      approvedHours: s.approved === undefined ? null : s.hours,
      hackatimeHours: s.approved === undefined ? s.hours : 999,
      silentReject: !!s.silent,
      createdAt: day(s.shipped),
      finalizedAt: s.approved ? day(s.approved) : null,
      project: { userId: s.userId ?? 1 },
    })),
  );
  const groupBy = jest
    .fn()
    .mockResolvedValue([{ userId: 1, _sum: { nowHackatimeHours: 81.26 } }]);
  const prisma = {
    submission: { findMany },
    project: { groupBy },
  } as unknown as Prisma.TransactionClient;
  return { prisma, findMany };
}

/** One person's hours on these ships, with the cutoff on Dec 25. */
const hours = async (ships: Ship[]) =>
  (await shipHoursFor(fakePrisma(ships).prisma, [1], day(25))).get(1);

describe('shipHoursFor', () => {
  it('adds up projects, by when they were shipped and by when they were approved', async () => {
    const result = await hours([
      { projectId: 2, hours: 30.25, shipped: 10, approved: 20 },
      { projectId: 1, hours: 40, shipped: 12, approved: 15 },
    ]);
    expect(result.shippedTotals).toEqual([
      { at: day(10), hours: 30.3 },
      { at: day(12), hours: 70.3 },
    ]);
    expect(result.approvedTotals).toEqual([
      { at: day(15), hours: 40 },
      { at: day(20), hours: 70.3 },
    ]);
    expect(result).toMatchObject({
      shipped: 70.3,
      approved: 70.3,
      pending: false,
      hiddenReject: false,
    });
  });

  it('counts an approval that comes after the cutoff', async () => {
    const result = await hours([
      { projectId: 1, hours: 40, shipped: 10, approved: 25 },
      { projectId: 2, hours: 40, shipped: 10, approved: 31 },
    ]);
    expect(result).toMatchObject({ approved: 80, pending: false });
  });

  it('counts what one still in review was shipped with, but not as approved', async () => {
    const result = await hours([
      { projectId: 1, hours: 40, shipped: 10, approved: 12 },
      { projectId: 2, hours: 31, shipped: 14 },
    ]);
    expect(result).toMatchObject({ shipped: 71, approved: 40, pending: true });
  });

  it("counts a project's latest ship, not all of them", async () => {
    const result = await hours([
      { hours: 40, shipped: 10, approved: 12 },
      { hours: 55, shipped: 14, approved: 16 },
      { hours: 60, shipped: 18 },
    ]);
    expect(result.approvedTotals.map((t) => t.hours)).toEqual([40, 55]);
    expect(result).toMatchObject({ shipped: 60, approved: 55, pending: true });
  });

  it('ignores an older ship approved after a newer one', async () => {
    const result = await hours([
      { hours: 40, shipped: 10, approved: 18 },
      { hours: 55, shipped: 14, approved: 16 },
    ]);
    expect(result.approvedTotals).toEqual([{ at: day(16), hours: 55 }]);
  });

  it('takes an old approval with no time as approved when shipped', async () => {
    const result = await hours([
      { hours: 40, shipped: 10, approved: null },
      { projectId: 2, hours: null, shipped: 11, approved: 12 },
    ]);
    expect(result.approvedTotals).toEqual([
      { at: day(10), hours: 40 },
      { at: day(12), hours: 40 },
    ]);
  });

  it('shows a silent reject as in review, except in the real numbers', async () => {
    const result = await hours([
      { hours: 40, shipped: 10, approved: 12 },
      { hours: 50, shipped: 14, silent: true },
      { projectId: 2, hours: 20, shipped: 14, approved: 15 },
    ]);
    expect(result).toMatchObject({
      shipped: 70,
      approved: 60,
      pending: true,
      hiddenReject: true,
      real: { shipped: 60, pending: false },
    });
  });

  it('keeps people apart, and only asks for ships made in time on live projects', async () => {
    const { prisma, findMany } = fakePrisma([
      { userId: 1, projectId: 1, hours: 40, shipped: 10, approved: 12 },
      { userId: 2, projectId: 2, hours: 9, shipped: 10 },
    ]);
    const result = await shipHoursFor(prisma, [1, 2, 3, 1], day(25));
    expect(result.get(1).shipped).toBe(40);
    expect(result.get(2).shipped).toBe(9);
    expect(result.get(3)).toMatchObject({ shipped: 0, approvedTotals: [] });
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          createdAt: { lte: day(25) },
          project: { userId: { in: [1, 2, 3] }, deletedAt: null },
        }) as unknown,
      }),
    );
  });
});

describe('crewHoursFor', () => {
  it('adds what they have tracked', async () => {
    const { prisma } = fakePrisma([{ hours: 40, shipped: 10 }]);
    const result = await crewHoursFor(prisma, [1, 2], day(25));
    expect(result.get(1)).toMatchObject({ tracked: 81.3, shipped: 40 });
    expect(result.get(2)).toMatchObject({ tracked: 0, shipped: 0 });
  });
});

describe('reachedAt', () => {
  const grew = [
    { at: day(10), hours: 40 },
    { at: day(15), hours: 70 },
    { at: day(20), hours: 90 },
  ];

  it('is when the total first came to the target', () => {
    expect(reachedAt(grew, 70)).toEqual(day(15));
    expect(reachedAt(grew, 70.1)).toEqual(day(20));
  });

  it('is null for someone who is short', () => {
    expect(reachedAt(grew, 91)).toBeNull();
    expect(reachedAt([], 70)).toBeNull();
  });
});
