import { Prisma } from '../../generated/prisma/client';
import { ticketItemId } from './crew-rules';

/**
 * When each of these people bought their Taiyaki Ticket, for those who have
 * one: the first purchase that wasn't refunded. It doesn't decide whether a
 * crew makes it (crew-hours.ts does), only that someone who has one can't
 * join. Only reads the shop's transactions; crews never write to them. Takes
 * the client, so a join can ask again inside its own transaction.
 */
export async function ticketsFor(
  prisma: Prisma.TransactionClient,
  userIds: number[],
): Promise<Map<number, Date>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const rows = await prisma.transaction.findMany({
    where: {
      userId: { in: ids },
      itemId: ticketItemId(),
      kind: 'ShopItem',
      refundedAt: null,
    },
    select: { userId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  const tickets = new Map<number, Date>();
  for (const r of rows) {
    if (!tickets.has(r.userId)) tickets.set(r.userId, r.createdAt);
  }
  return tickets;
}
