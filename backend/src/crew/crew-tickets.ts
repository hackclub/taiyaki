import { PrismaService } from '../prisma.service';
import { ticketItemId } from './crew-rules';

/**
 * When each of these people bought their Taiyaki Ticket, for those who have
 * one: the first purchase that wasn't refunded, whichever crew or date it was
 * for. Only reads the shop's transactions; crews never write to them.
 */
export async function ticketsFor(
  prisma: PrismaService,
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
