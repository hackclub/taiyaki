import type { PrismaService } from '../prisma.service';
import { ticketsFor } from './crew-tickets';

interface Row {
  userId: number;
  itemId: number;
  kind: string;
  refundedAt: Date | null;
  createdAt: Date;
}

const day = (d: number) => new Date(Date.UTC(2026, 11, d));

const row = (over: Partial<Row>): Row => ({
  userId: 1,
  itemId: 190,
  kind: 'ShopItem',
  refundedAt: null,
  createdAt: day(22),
  ...over,
});

interface Query {
  where: { userId: { in: number[] } } & Partial<Omit<Row, 'userId'>>;
  orderBy: unknown;
}

/** Answers findMany from `rows`, honouring exactly the filters it's given. */
function fakePrisma(rows: Row[]) {
  const findMany = jest.fn(({ where, orderBy }: Query) => {
    expect(orderBy).toEqual({ createdAt: 'asc' });
    const { userId, ...exact } = where;
    return Promise.resolve(
      rows
        .filter((r) => userId.in.includes(r.userId))
        .filter((r) => Object.entries(exact).every(([k, v]) => r[k] === v))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    );
  });
  // Only a read is there to call: writing a transaction would throw.
  const prisma = { transaction: { findMany } } as unknown as PrismaService;
  return { prisma, findMany };
}

describe('ticketsFor', () => {
  it("finds each person's ticket in one query", async () => {
    const { prisma, findMany } = fakePrisma([
      row({ userId: 1, createdAt: day(22) }),
      row({ userId: 2, createdAt: day(24) }),
      row({ userId: 9 }),
    ]);
    const tickets = await ticketsFor(prisma, [1, 2, 3, 1]);
    expect([...tickets]).toEqual([
      [1, day(22)],
      [2, day(24)],
    ]);
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it("doesn't count a refunded ticket", async () => {
    const { prisma } = fakePrisma([row({ refundedAt: day(23) })]);
    expect((await ticketsFor(prisma, [1])).size).toBe(0);
  });

  it('counts from the new purchase after a refund', async () => {
    const { prisma } = fakePrisma([
      row({ createdAt: day(22), refundedAt: day(23) }),
      row({ createdAt: day(25) }),
    ]);
    expect((await ticketsFor(prisma, [1])).get(1)).toEqual(day(25));
  });

  it('ignores other shop items and balance adjustments', async () => {
    const { prisma } = fakePrisma([
      row({ itemId: 12 }),
      row({ kind: 'AdminAdjustment' }),
    ]);
    expect((await ticketsFor(prisma, [1])).size).toBe(0);
  });

  it('takes the first of two tickets', async () => {
    const { prisma } = fakePrisma([
      row({ createdAt: day(26) }),
      row({ createdAt: day(22) }),
    ]);
    expect((await ticketsFor(prisma, [1])).get(1)).toEqual(day(22));
  });
});
