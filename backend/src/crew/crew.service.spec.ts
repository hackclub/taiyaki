import type { PrismaService } from '../prisma.service';
import type { SlackService } from '../slack/slack.service';
import type { CrewSlackService } from './crew-slack.service';
import { CrewService } from './crew.service';
import { tierByKey } from './crew-rules';

const hard = tierByKey('hard');
const BEFORE = new Date('2026-12-24T12:00:00Z');
const CLOSED = new Date('2026-12-30T12:00:00Z');
const AFTER = new Date('2027-01-01T05:05:00Z');

interface Ticket {
  userId: number;
  createdAt: Date;
  refundedAt: Date | null;
}
interface Member {
  id: number;
  crewId: number;
  userId: number;
  joinedAt: Date;
  leftAt: Date | null;
  leftReason: string | null;
  lastNudgedAt: Date | null;
  discountGivenAt: Date | null;
  discountGivenById: number | null;
  user: ReturnType<typeof user>;
}
type ById = { where: { id: number } };
type ByUser = { where: { userId: number } };
type Data = { data: Record<string, unknown> };

const user = (userId: number) => ({
  userId,
  slackUserId: `U${userId}`,
  displayName: `player${userId}`,
  firstName: 'Real',
  lastName: 'Name',
  email: `player${userId}@example.com`,
  timezone: 'America/New_York',
  isFraud: false,
  isSus: false,
  hackatimeAccount: `h${userId}`,
});

/** A crew of these user IDs on Hard, joined 10 days before Christmas Eve. */
const crewOf = (userIds: number[]) => ({
  crewId: 1,
  name: 'Toasty Guppies',
  tier: 'hard',
  inviteCode: 'abcd2345',
  formedAt: userIds.length > 1 ? new Date('2026-12-14T12:00:00Z') : null,
  createdAt: new Date('2026-12-14T12:00:00Z'),
  slackChannelId: null,
  lastCheckinAt: null,
  resultPostedAt: null,
  madeItPostedAt: null,
  members: userIds.map((userId): Member => ({
    id: userId * 10,
    crewId: 1,
    userId,
    joinedAt: new Date('2026-12-14T12:00:00Z'),
    leftAt: null,
    leftReason: null,
    lastNudgedAt: null,
    discountGivenAt: null,
    discountGivenById: null,
    user: user(userId),
  })),
});

describe('CrewService', () => {
  let crew: ReturnType<typeof crewOf>;
  let tickets: Ticket[];
  let posts: string[];
  let dms: string[];
  let service: CrewService;

  const buy = (userId: number, createdAt = new Date('2026-12-23T12:00:00Z')) =>
    tickets.push({ userId, createdAt, refundedAt: null });
  const memberOf = (userId: number) =>
    crew.members.find((m) => m.userId === userId);

  beforeEach(() => {
    jest.useFakeTimers({ now: BEFORE });
    tickets = [];
    posts = [];
    dms = [];

    // One crew in memory, with just the queries the crew service makes.
    // Transactions can only be read, so any write to them would throw.
    const prisma = {
      user: {
        findUnique: ({ where }: ByUser) => Promise.resolve(user(where.userId)),
        findMany: () => Promise.resolve([]),
      },
      transaction: {
        findMany: ({
          where,
        }: {
          where: { userId: { in: number[] }; refundedAt: null };
        }) =>
          Promise.resolve(
            tickets.filter(
              (t) =>
                where.userId.in.includes(t.userId) &&
                t.refundedAt === where.refundedAt,
            ),
          ),
      },
      userDailyActivity: { findMany: () => Promise.resolve([]) },
      crew: {
        findMany: () => Promise.resolve([crew]),
        findUnique: () => Promise.resolve(crew),
        findUniqueOrThrow: () => Promise.resolve(crew),
        update: ({ data }: Data) => Promise.resolve(Object.assign(crew, data)),
        // OR is the check-in's "not in the last 6 days", always true here
        updateMany: ({ where, data }: Data & { where: object }) => {
          const free = Object.entries(where).every(
            ([k, v]) => k === 'OR' || crew[k] === v,
          );
          if (free) Object.assign(crew, data);
          return Promise.resolve({ count: free ? 1 : 0 });
        },
      },
      crewMember: {
        findUnique: ({ where }: ById) => {
          const m = crew.members.find((x) => x.id === where.id);
          return Promise.resolve(m && { ...m, crew });
        },
        findFirst: ({ where }: ByUser) =>
          Promise.resolve(memberOf(where.userId)),
        findMany: ({ where }: ByUser) =>
          Promise.resolve(
            crew.members
              .filter((m) => m.userId === where.userId && !m.leftAt)
              .map((m) => ({ ...m, crew })),
          ),
        count: () =>
          Promise.resolve(crew.members.filter((m) => !m.leftAt).length),
        create: ({ data }: { data: { userId: number } }) => {
          crew.members.push(...crewOf([data.userId]).members);
          return Promise.resolve();
        },
        update: ({ where, data }: ById & Data) =>
          Promise.resolve(
            Object.assign(
              crew.members.find((m) => m.id === where.id),
              data,
            ),
          ),
        updateMany: () => Promise.resolve({ count: 1 }),
      },
      // no hours for anyone, and row locks do nothing
      $queryRaw: () => Promise.resolve([]),
      $transaction: (fn: (tx: unknown) => Promise<void>) => fn(prisma),
    };
    const slack = { getDisplayNames: () => Promise.resolve(new Map()) };
    const fih = {
      enabled: true,
      postToGroup: (_ids: string[], text: string) => {
        posts.push(text);
        return Promise.resolve('G1');
      },
      dm: (slackId: string) => {
        dms.push(slackId);
        return Promise.resolve(true);
      },
    };
    crew = crewOf([1, 2]);
    service = new CrewService(
      prisma as unknown as PrismaService,
      slack as unknown as SlackService,
      fih as unknown as CrewSlackService,
    );
  });

  afterEach(() => jest.useRealTimers());

  describe('who can start or join', () => {
    it("blocks someone who has a ticket, and doesn't block on hours", async () => {
      expect((await service.getMe(3)).you).toMatchObject({
        hasTicket: false,
        blockedReason: null,
      });
      buy(3);
      const { you } = await service.getMe(3);
      expect(you.hasTicket).toBe(true);
      expect(you.blockedReason).toContain('already have your Taiyaki Ticket');
      await expect(
        service.join(3, { code: 'abcd2345', agreeToShare: true }),
      ).rejects.toThrow('already have your Taiyaki Ticket');
    });

    it('takes a third person while someone still needs a ticket', async () => {
      buy(1);
      expect((await service.getMe(1)).crew.canInvite).toBe(true);
      const me = await service.join(3, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(3);
      expect(me.crew.status).toBe('active');
    });

    it('takes nobody once the crew has made it', async () => {
      buy(1);
      buy(2);
      expect((await service.getMe(1)).crew).toMatchObject({
        status: 'made_it',
        canInvite: false,
      });
      await expect(
        service.join(3, { code: 'abcd2345', agreeToShare: true }),
      ).rejects.toThrow('already made it');
    });
  });

  describe('leaving and removing', () => {
    it('lets someone leave until the crew has made it', async () => {
      buy(1);
      buy(2);
      await expect(service.leave(1)).rejects.toThrow('already made it');
      expect(memberOf(1).leftAt).toBeNull();

      tickets.pop();
      await service.leave(2);
      expect(memberOf(2).leftReason).toBe('left');
    });

    it("can't remove an idle crewmate who has their ticket", async () => {
      buy(2);
      const { crew: mine } = await service.getMe(1);
      expect(mine.members.map((m) => m.removable)).toEqual([false, false]);
      await expect(service.removeMember(1, 20)).rejects.toThrow(
        'already have their ticket',
      );

      tickets = [];
      await service.removeMember(1, 20);
      expect(memberOf(2).leftReason).toBe('removed');
    });
  });

  it('shows crewmates that someone has a ticket, but not when they got it', async () => {
    buy(2, new Date('2026-12-23T12:34:56Z'));
    const { crew: mine } = await service.getMe(1);
    expect(mine.members[1].status).toBe('has_ticket');
    const json = JSON.stringify(mine);
    expect(json).not.toContain('12:34:56');
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('Real');
  });

  describe('results', () => {
    it('posts "made it" once, before the date', async () => {
      buy(1);
      await service.postResults(BEFORE);
      expect(posts).toHaveLength(0);

      buy(2);
      await service.postResults(BEFORE);
      await service.postResults(BEFORE);
      await service.postResults(AFTER);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toContain('made it!');
    });

    it('posts a miss once, only after the date', async () => {
      buy(1);
      buy(2, new Date(hard.deadline.getTime() + 1000));
      await service.postResults(hard.deadline);
      expect(posts).toHaveLength(0);

      await service.postResults(AFTER);
      await service.postResults(AFTER);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toContain("Time's up");
    });

    it('never tells a crew it missed after telling it that it made it', async () => {
      buy(1);
      buy(2);
      await service.postResults(BEFORE);
      tickets[0].refundedAt = CLOSED;
      await service.postResults(AFTER);
      expect(posts).toHaveLength(1);
    });

    it('posts "made it" after a miss if an admin takes someone out', async () => {
      crew = crewOf([1, 2, 3]);
      buy(1);
      buy(2);
      await service.postResults(AFTER);
      jest.setSystemTime(AFTER);
      await service.adminRemoveMember(30);
      await service.postResults(AFTER);
      expect(posts).toHaveLength(2);
      expect(posts[1]).toContain('made it!');
    });

    it('DMs the one person in a crew that never formed', async () => {
      crew = crewOf([1]);
      await service.postResults(BEFORE);
      expect(dms).toEqual([]);
      await service.postResults(CLOSED);
      await service.postResults(CLOSED);
      expect(dms).toEqual(['U1']);
      expect(posts).toHaveLength(0);
    });
  });

  it('nudges only people who still need a ticket', async () => {
    buy(1);
    await service.sendNudges(BEFORE);
    expect(dms).toEqual(['U2']);
  });

  it('skips check-ins for a crew that made it or has one person left', async () => {
    await service.postCheckins(BEFORE);
    expect(posts).toHaveLength(1);

    buy(1);
    buy(2);
    expect(await service.postCheckins(BEFORE)).toBe(0);

    tickets = [];
    memberOf(2).leftAt = CLOSED;
    expect(await service.postCheckins(CLOSED)).toBe(0);
    expect(posts).toHaveLength(1);
  });

  describe('the admin page', () => {
    it('owes the discount to everyone in a crew that made it', async () => {
      buy(1);
      buy(2);
      const { crews, summary } = await service.adminList();
      expect(crews[0].status).toBe('made_it');
      expect(crews[0].members.map((m) => m.discountOwed)).toEqual([true, true]);
      expect(summary.discountHoursOwed).toBe(10);
      await service.adminSetDiscountGiven(99, 10, true);
      expect(memberOf(1)).toMatchObject({ discountGivenById: 99 });
    });

    it('shows a late ticket, without owing anything for it', async () => {
      const late = new Date(hard.deadline.getTime() + 1000);
      buy(1);
      buy(2, late);
      jest.setSystemTime(AFTER);
      const { crews, summary } = await service.adminList();
      expect(crews[0].status).toBe('missed');
      expect(crews[0].members[1]).toMatchObject({
        status: 'missed',
        ticketBoughtAt: late.toISOString(),
        discountOwed: false,
      });
      expect(summary.discountHoursOwed).toBe(0);
      await expect(service.adminSetDiscountGiven(99, 10, true)).rejects.toThrow(
        "hasn't made it",
      );
    });
  });
});
