import { ConflictException, Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma.service';
import type { BalanceService } from '../balance/balance.service';
import type { SlackService } from '../slack/slack.service';
import type { CrewSlackService } from './crew-slack.service';
import { CrewService, cleanCrewName } from './crew.service';
import { tierByKey } from './crew-rules';

const hard = tierByKey('hard');
const BEFORE = new Date('2026-12-29T12:00:00Z');
const CLOSED = new Date('2027-01-04T12:00:00Z');
const AFTER = new Date('2027-01-06T05:05:00Z');

interface Ticket {
  userId: number;
  createdAt: Date;
  refundedAt: Date | null;
}
interface Ship {
  projectId: number;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  silentReject: boolean;
  approvedHours: number | null;
  hackatimeHours: number;
  createdAt: Date;
  /** When it was approved. */
  finalizedAt: Date | null;
  project: { userId: number };
}
interface Member {
  id: number;
  crewId: number;
  userId: number;
  joinedAt: Date;
  leftAt: Date | null;
  discountGivenAt: Date | null;
  discountGivenById: number | null;
  fineTakenAt: Date | null;
  fineTakenById: number | null;
  user: ReturnType<typeof user>;
}
type ById = { where: { id: number } };
type ByUser = { where: { userId: number } };
type Where = { where: Record<string, unknown> };
type Data = { data: Record<string, unknown> };

/** Whether a row fits a Prisma filter, for the operators the service uses. */
function fits(row: object, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, want]) => {
    const have = (row as Record<string, unknown>)[key];
    if (want instanceof Date) {
      return have instanceof Date && have.getTime() === want.getTime();
    }
    if (want === null || typeof want !== 'object') return have === want;
    return (want as { in: unknown[] }).in.includes(have);
  });
}

/** updateMany on some rows: only the ones that fit change. */
function updateMany(rows: object[], { where, data }: Where & Data) {
  const hit = rows.filter((r) => fits(r, where));
  for (const r of hit) Object.assign(r, data);
  return Promise.resolve({ count: hit.length });
}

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

/** A crew of these user IDs on Hard, joined 10 days before the tests' usual now (BEFORE). */
const crewOf = (userIds: number[]) => ({
  crewId: 1,
  name: 'Toasty Guppies',
  tier: 'hard',
  inviteCode: 'abcd2345',
  formedAt: userIds.length > 1 ? new Date('2026-12-19T12:00:00Z') : null,
  createdAt: new Date('2026-12-19T12:00:00Z'),
  slackChannelId: null,
  members: userIds.map((userId): Member => ({
    id: userId * 10,
    crewId: 1,
    userId,
    joinedAt: new Date('2026-12-19T12:00:00Z'),
    leftAt: null,
    discountGivenAt: null,
    discountGivenById: null,
    fineTakenAt: null,
    fineTakenById: null,
    user: user(userId),
  })),
});

describe('CrewService', () => {
  let crew: ReturnType<typeof crewOf>;
  let tickets: Ticket[];
  let ships: Ship[];
  let posts: string[];
  let activity: { userId: number; localDate: Date; seconds: number }[];
  let locks: string[];
  let warn: jest.SpiedFunction<Logger['warn']>;
  let service: CrewService;
  /** Runs just before each transaction, after any checks made outside it. */
  let beforeTransaction: () => void;
  let fih: {
    enabled: boolean;
    /** False: Slack refuses everything. */
    up: boolean;
    postToGroup: (ids: string[], text: string) => Promise<string | null>;
  };

  const buy = (userId: number, createdAt = new Date('2026-12-28T12:00:00Z')) =>
    tickets.push({ userId, createdAt, refundedAt: null });
  /** They ship a project of its own, and it waits for a review. */
  const ship = (
    userId: number,
    hackatimeHours = hard.targetHours,
    createdAt = new Date('2026-12-27T12:00:00Z'),
  ) => {
    const made: Ship = {
      projectId: ships.length + 1,
      approvalStatus: 'pending',
      silentReject: false,
      approvedHours: null,
      hackatimeHours,
      createdAt,
      finalizedAt: null,
      project: { userId },
    };
    ships.push(made);
    return made;
  };
  /** A review passes a ship, for all its hours unless told otherwise. */
  const pass = (s: Ship, approvedHours = s.hackatimeHours) =>
    Object.assign(s, {
      approvalStatus: 'approved',
      approvedHours,
      finalizedAt: new Date(),
    });
  /** They ship a project, and it's approved. */
  const approve = (userId: number, hours?: number) => pass(ship(userId, hours));
  /** An organizer turns down everything of theirs. */
  const reject = (userId: number) => {
    for (const s of ships) {
      if (s.project.userId === userId) s.approvalStatus = 'rejected';
    }
  };
  const memberOf = (userId: number) =>
    crew.members.find((m) => m.userId === userId);
  /** They joined an hour ago, so they can still leave. */
  const justJoined = (userId: number) => {
    memberOf(userId).joinedAt = new Date(Date.now() - 3_600_000);
  };
  /** A read returns a copy, as Prisma's does: later writes don't show in it. */
  const snapshot = () => ({
    ...crew,
    members: crew.members.map((m) => ({ ...m })),
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: BEFORE });
    tickets = [];
    ships = [];
    posts = [];
    activity = [];
    locks = [];
    beforeTransaction = () => {};
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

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
      submission: {
        findMany: ({
          where,
        }: {
          where: {
            createdAt: { lte: Date };
            project: { userId: { in: number[] } };
          };
        }) =>
          Promise.resolve(
            ships.filter(
              (s) =>
                (s.approvalStatus !== 'rejected' || s.silentReject) &&
                s.createdAt <= where.createdAt.lte &&
                where.project.userId.in.includes(s.project.userId),
            ),
          ),
      },
      project: { groupBy: () => Promise.resolve([]) },
      userDailyActivity: { findMany: () => Promise.resolve(activity) },
      crew: {
        findMany: () => Promise.resolve([snapshot()]),
        findUnique: () => Promise.resolve(snapshot()),
        // only asked for by a change to the crew, which wants who's in it now
        findUniqueOrThrow: () =>
          Promise.resolve({
            formedAt: crew.formedAt,
            members: snapshot().members.filter((m) => !m.leftAt),
          }),
        update: ({ data }: Data) => Promise.resolve(Object.assign(crew, data)),
      },
      crewMember: {
        findUnique: ({ where }: ById) => {
          const m = crew.members.find((x) => x.id === where.id);
          return Promise.resolve(m && { ...m, crew: snapshot() });
        },
        findFirst: ({ where }: Where) =>
          Promise.resolve(crew.members.find((m) => fits(m, where)) ?? null),
        findMany: ({ where }: ByUser) =>
          Promise.resolve(
            crew.members
              .filter((m) => m.userId === where.userId && !m.leftAt)
              .map((m) => ({ ...m, crew })),
          ),
        count: () =>
          Promise.resolve(crew.members.filter((m) => !m.leftAt).length),
        create: ({ data }: { data: { userId: number } }) => {
          const [joiner] = crewOf([data.userId]).members;
          crew.members.push({ ...joiner, joinedAt: new Date() });
          return Promise.resolve();
        },
        update: ({ where, data }: ById & Data) =>
          Promise.resolve(
            Object.assign(
              crew.members.find((m) => m.id === where.id),
              data,
            ),
          ),
        updateMany: (args: Where & Data) => updateMany(crew.members, args),
      },
      // row locks are only written down
      $queryRaw: (sql: readonly string[], ...values: unknown[]) => {
        const [, table] = /FROM (\w+) WHERE .*/.exec(sql.join('?')) ?? [];
        if (sql.join('').includes('FOR UPDATE')) {
          locks.push(`${table} ${(values as number[]).join(',')}`);
        }
        return Promise.resolve([]);
      },
      $transaction: (fn: (tx: unknown) => Promise<unknown>) => {
        beforeTransaction();
        return fn(prisma);
      },
    };
    const slack = { getDisplayNames: () => Promise.resolve(new Map()) };
    fih = {
      enabled: true,
      up: true,
      postToGroup: (_ids, text) => {
        if (fih.up) posts.push(text);
        return Promise.resolve(fih.up ? 'G1' : null);
      },
    };
    crew = crewOf([1, 2]);
    service = new CrewService(
      prisma as unknown as PrismaService,
      slack as unknown as SlackService,
      fih as unknown as CrewSlackService,
      {
        getUserBalance: (userId: number) =>
          Promise.resolve({ balance: userId * 10 }),
      } as unknown as BalanceService,
    );
  });

  afterEach(async () => {
    await service.announcementsSent();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('tells you what you can spend, and only you', async () => {
    const me = await service.getMe(2);
    expect(me.you.hoursToSpend).toBe(20);
    for (const m of me.crew.members) {
      expect(m).not.toHaveProperty('hoursToSpend');
    }
  });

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

    it('takes a third person while someone still needs hours', async () => {
      approve(1);
      expect((await service.getMe(1)).crew.canInvite).toBe(true);
      const me = await service.join(3, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(3);
      expect(me.crew.status).toBe('active');
    });

    it('takes nobody once the crew has made it', async () => {
      approve(1);
      approve(2);
      expect((await service.getMe(1)).crew).toMatchObject({
        status: 'made_it',
        canInvite: false,
      });
      await expect(
        service.join(3, { code: 'abcd2345', agreeToShare: true }),
      ).rejects.toThrow('already made it');
    });

    it('takes back someone who left', async () => {
      crew = crewOf([1, 2, 3]);
      Object.assign(memberOf(3), { leftAt: BEFORE });
      const me = await service.join(3, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(3);
    });
  });

  // Checked again inside the transaction, once they can't buy one.
  it('stops someone who buys a ticket while joining', async () => {
    beforeTransaction = () => buy(3);
    await expect(
      service.join(3, { code: 'abcd2345', agreeToShare: true }),
    ).rejects.toThrow('already have your Taiyaki Ticket');
    expect(crew.members).toHaveLength(2);
  });

  describe('getting there', () => {
    const status = async () => (await service.getMe(1)).crew.status;

    it("takes the tier's hours from everyone, added up", async () => {
      approve(1);
      approve(2, 40);
      expect(await status()).toBe('active');
      approve(2, 29.9);
      expect(await status()).toBe('active');
      approve(2, 0.1);
      expect(await status()).toBe('made_it');
    });

    it('is in review once everyone has shipped, until the last approval', async () => {
      approve(1);
      approve(2, 40);
      const last = ship(2, 30);
      const { crew: mine } = await service.getMe(1);
      expect(mine.status).toBe('in_review');
      expect(mine.members).toMatchObject([
        { status: 'approved', shippedHours: 70, approvedHours: 70 },
        { status: 'awaiting_review', shippedHours: 70, approvedHours: 40 },
      ]);
      expect((await service.adminList()).summary.discountHoursOwed).toBe(0);
      pass(last);
      expect(await status()).toBe('made_it');
    });

    it("doesn't take a ticket, or count one", async () => {
      buy(1);
      buy(2);
      expect(await status()).toBe('active');
    });

    it('says when your own discount has been given', async () => {
      approve(1);
      approve(2);
      expect((await service.getMe(1)).crew.discountGiven).toBe(false);
      await service.adminSetDiscountGiven(99, 10, true);
      expect((await service.getMe(1)).crew.discountGiven).toBe(true);
      expect((await service.getMe(2)).crew.discountGiven).toBe(false);
    });

    it('only wins you one discount', async () => {
      approve(1);
      approve(2);
      jest.setSystemTime(AFTER);
      const { crew: mine, you } = await service.getMe(1);
      expect(mine).toBeNull();
      expect(you.blockedReason).toContain('already have a discount');
      await expect(
        service.create(1, { tier: 'medium', agreeToShare: true }),
      ).rejects.toThrow('already have a discount');
    });

    it('keeps you out of another crew while the last one is in review', async () => {
      approve(1);
      const last = ship(2);
      jest.setSystemTime(AFTER);
      const { crew: mine, you, pastCrews } = await service.getMe(1);
      expect(mine).toBeNull();
      expect(pastCrews).toMatchObject([{ status: 'in_review', fined: false }]);
      expect(you.blockedReason).toContain('still in review');
      await expect(
        service.create(1, { tier: 'medium', agreeToShare: true }),
      ).rejects.toThrow('still in review');
      last.approvalStatus = 'rejected';
      expect((await service.getMe(1)).you.blockedReason).toBeNull();
    });

    it('lets you try again on a later date after missing one', async () => {
      approve(1);
      jest.setSystemTime(AFTER);
      expect((await service.getMe(1)).you.blockedReason).toBeNull();
    });
  });

  it('locks the crew, then whoever is joining', async () => {
    await service.join(3, { code: 'abcd2345', agreeToShare: true });
    expect(locks).toEqual(['crews 1', 'users 3']);

    locks = [];
    await service.leave(3);
    expect(locks).toEqual(['crews 1']);
  });

  describe('leaving', () => {
    it('takes two clicks at once, and posts nothing', async () => {
      crew = crewOf([1, 2, 3]);
      justJoined(3);
      await Promise.all([service.leave(3), service.leave(3)]);
      await service.announcementsSent();
      expect(memberOf(3).leftAt).toEqual(BEFORE);
      expect(posts).toEqual([]);
    });

    it('lets someone leave in their first 24 hours, and not after', async () => {
      justJoined(2);
      const { crew: mine } = await service.getMe(2);
      expect(mine).toMatchObject({
        canLeave: true,
        leaveBy: '2026-12-30T11:00:00.000Z',
      });
      // each person's own 24 hours
      expect((await service.getMe(1)).crew.canLeave).toBe(false);
      await expect(service.leave(1)).rejects.toThrow('your first 24 hours');
      expect(memberOf(1).leftAt).toBeNull();

      jest.setSystemTime(new Date('2026-12-30T11:00:01Z'));
      expect((await service.getMe(2)).crew.canLeave).toBe(false);
      await expect(service.leave(2)).rejects.toThrow('your first 24 hours');

      jest.setSystemTime(new Date('2026-12-30T11:00:00Z'));
      await service.leave(2);
      expect(memberOf(2).leftAt).toEqual(new Date());
    });

    it('lets someone on their own leave any time', async () => {
      justJoined(2);
      await service.leave(2);
      expect((await service.getMe(1)).crew.canLeave).toBe(true);
      await service.leave(1);
      expect(memberOf(1).leftAt).toEqual(BEFORE);
    });

    it("doesn't let anyone leave a crew that has made it", async () => {
      approve(1);
      approve(2);
      justJoined(1);
      expect((await service.getMe(1)).crew.canLeave).toBe(false);
      await expect(service.leave(1)).rejects.toThrow('already made it');
      expect(memberOf(1).leftAt).toBeNull();
    });
  });

  it('shows crewmates that someone has their hours, and nothing private', async () => {
    approve(2).finalizedAt = new Date('2026-12-28T12:34:56Z');
    buy(2, new Date('2026-12-28T12:43:21Z'));
    const { crew: mine } = await service.getMe(1);
    expect(mine.members[1]).toMatchObject({
      status: 'approved',
      approvedHours: 70,
    });
    const json = JSON.stringify(mine);
    expect(json).not.toContain('12:34:56');
    expect(json).not.toContain('12:43:21');
    expect(json).not.toContain('icket');
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('Real');
  });

  describe('announcements', () => {
    it("don't hold up the player, and go out in order", async () => {
      crew = crewOf([1]);
      let answer: (channel: string) => void;
      const post = fih.postToGroup;
      fih.postToGroup = async (ids, text) => {
        await new Promise((r) => (answer = r));
        return post(ids, text);
      };
      const me = await service.join(2, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(2);
      expect(posts).toHaveLength(0);

      fih.postToGroup = post;
      await service.join(3, { code: 'abcd2345', agreeToShare: true });
      expect(posts).toHaveLength(0);

      answer('G1');
      await service.announcementsSent();
      expect(posts).toHaveLength(2);
      expect(posts[0]).toContain("you're a crew now");
      expect(posts[1]).toContain('<@U3> just joined');
    });

    it('only log a failure, and the next one still goes out', async () => {
      crew = crewOf([1]);
      const post = fih.postToGroup;
      fih.postToGroup = () => Promise.reject(new Error('boom'));
      await service.join(2, { code: 'abcd2345', agreeToShare: true });
      await service.announcementsSent();
      expect(warn).toHaveBeenCalledWith('Crew 1 announcement failed: boom');

      fih.postToGroup = post;
      await service.join(3, { code: 'abcd2345', agreeToShare: true });
      await service.announcementsSent();
      expect(posts).toHaveLength(1);
    });
  });

  it('lights the flame on the evening a crew forms', async () => {
    // 9pm on Dec 26 in New York, already Dec 27 in UTC
    const formed = new Date('2026-12-27T02:00:00Z');
    crew.formedAt = formed;
    for (const m of crew.members) m.joinedAt = formed;
    activity = [1, 2].map((userId) => ({
      userId,
      localDate: new Date('2026-12-26T00:00:00Z'),
      seconds: 3600,
    }));
    jest.setSystemTime(new Date('2026-12-27T03:00:00Z'));
    const { flame } = (await service.getMe(1)).crew;
    expect(flame).toMatchObject({ streak: 1, litToday: true });
    expect(flame.days[6]).toEqual({ date: '2026-12-26', lit: true });
    expect(flame.days[5].lit).toBe(false);
  });

  describe('the fine', () => {
    const fines = async () => {
      const { crews, summary } = await service.adminList();
      return {
        owing: crews[0].members.filter((m) => m.fined).map((m) => m.userId),
        owed: summary.fineHoursOwed,
        taken: summary.fineHoursTaken,
      };
    };

    it('is owed by the whole crew once it misses its date', async () => {
      approve(1);
      expect(await fines()).toEqual({ owing: [], owed: 0, taken: 0 });
      jest.setSystemTime(AFTER);
      expect(await fines()).toEqual({ owing: [1, 2], owed: 4, taken: 0 });
      expect((await service.getMe(2)).pastCrews[0]).toMatchObject({
        status: 'missed',
        fined: true,
        fineTaken: false,
      });
    });

    it("isn't owed by a crew that made it or never formed", async () => {
      approve(1);
      approve(2);
      jest.setSystemTime(AFTER);
      expect((await fines()).owing).toEqual([]);

      crew = crewOf([3]);
      expect((await fines()).owing).toEqual([]);
      expect((await service.getMe(3)).pastCrews[0]).toMatchObject({
        status: 'unformed',
        fined: false,
      });
    });

    it("isn't owed by someone whose crewmates all left", async () => {
      jest.setSystemTime(CLOSED);
      justJoined(2);
      await service.leave(2);
      jest.setSystemTime(AFTER);
      expect((await service.adminList()).crews[0].status).toBe('missed');
      expect((await fines()).owing).toEqual([]);
    });

    it("isn't owed by someone who left, even once signup had closed", async () => {
      crew = crewOf([1, 2, 3]);
      jest.setSystemTime(CLOSED);
      justJoined(3);
      await service.leave(3);
      jest.setSystemTime(AFTER);
      expect((await fines()).owing).toEqual([1, 2]);
    });

    it('can be marked taken once, and taken back', async () => {
      await expect(service.adminSetFineTaken(99, 10, true)).rejects.toThrow(
        "doesn't owe a fine",
      );
      jest.setSystemTime(AFTER);
      await service.adminSetFineTaken(99, 10, true);
      await expect(
        service.adminSetFineTaken(98, 10, true),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(memberOf(1).fineTakenById).toBe(99);
      expect(await fines()).toMatchObject({ owed: 2, taken: 2 });
      expect((await service.getMe(1)).pastCrews[0].fineTaken).toBe(true);

      await service.adminSetFineTaken(99, 10, false);
      expect(await fines()).toMatchObject({ owed: 4, taken: 0 });
    });
  });

  describe('the admin page', () => {
    it('owes the discount to everyone in a crew that made it', async () => {
      approve(1);
      approve(2);
      const { crews, summary } = await service.adminList();
      expect(crews[0].status).toBe('made_it');
      expect(crews[0].members.map((m) => m.discountOwed)).toEqual([true, true]);
      expect(summary.discountHoursOwed).toBe(10);
      await service.adminSetDiscountGiven(99, 10, true);
      expect(memberOf(1)).toMatchObject({ discountGivenById: 99 });
    });

    it('shows when someone bought their ticket', async () => {
      buy(1);
      const [mine, theirs] = (await service.adminList()).crews[0].members;
      expect(mine.ticketBoughtAt).toBe('2026-12-28T12:00:00.000Z');
      expect(theirs.ticketBoughtAt).toBeNull();
    });

    it('refuses to mark the same discount twice', async () => {
      approve(1);
      approve(2);
      await service.adminSetDiscountGiven(99, 10, true);
      await expect(
        service.adminSetDiscountGiven(98, 10, true),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(memberOf(1).discountGivenById).toBe(99);
    });

    it('keeps the result when a ship is rejected after its discount is given', async () => {
      approve(1);
      approve(2);
      await service.adminSetDiscountGiven(99, 10, true);
      reject(1);
      expect((await service.adminList()).crews[0].status).toBe('made_it');
      // the other one can still be given theirs
      await service.adminSetDiscountGiven(99, 20, true);
      reject(2);
      jest.setSystemTime(AFTER);
      const { crews, summary } = await service.adminList();
      expect(crews[0].status).toBe('made_it');
      expect(summary).toMatchObject({
        discountHoursOwed: 0,
        discountHoursGiven: 10,
      });
      expect((await service.getMe(1)).pastCrews[0]).toMatchObject({
        status: 'made_it',
        discountGiven: true,
      });
    });

    it('keeps a crew nobody joined as a past crew once signup closes', async () => {
      crew = crewOf([1]);
      let me = await service.getMe(1);
      expect(me.crew.status).toBe('forming');
      expect(me.pastCrews).toEqual([]);

      jest.setSystemTime(CLOSED);
      me = await service.getMe(1);
      expect(me.crew).toBeNull();
      expect(me.pastCrews).toMatchObject([
        { name: 'Toasty Guppies', status: 'unformed', discountGiven: false },
      ]);
    });

    it('goes by the real hours again after an undo', async () => {
      approve(1);
      approve(2);
      await service.adminSetDiscountGiven(99, 10, true);
      await service.adminSetDiscountGiven(99, 10, false);
      let list = await service.adminList();
      expect(list.crews[0].status).toBe('made_it');
      expect(list.summary.discountHoursOwed).toBe(10);

      await service.adminSetDiscountGiven(99, 10, true);
      reject(1);
      await service.adminSetDiscountGiven(99, 10, false);
      list = await service.adminList();
      expect(list.crews[0].status).toBe('active');
      expect(list.summary.discountHoursOwed).toBe(0);
    });

    it('owes it whenever the approval comes, for hours shipped in time', async () => {
      approve(1);
      const last = ship(2);
      jest.setSystemTime(AFTER);
      let list = await service.adminList();
      expect(list.crews[0].status).toBe('in_review');
      expect(list.summary).toMatchObject({
        discountHoursOwed: 0,
        fineHoursOwed: 0,
      });
      await expect(service.adminSetDiscountGiven(99, 10, true)).rejects.toThrow(
        "hasn't made it",
      );
      jest.setSystemTime(new Date('2027-02-01T12:00:00Z'));
      pass(last);
      list = await service.adminList();
      expect(list.crews[0].status).toBe('made_it');
      expect(list.summary.discountHoursOwed).toBe(10);
    });

    it("doesn't count hours shipped late", async () => {
      approve(1);
      pass(ship(2, 70, new Date(hard.deadline.getTime() + 1)));
      jest.setSystemTime(AFTER);
      const { crews, summary } = await service.adminList();
      expect(crews[0]).toMatchObject({ status: 'missed', targetHours: 70 });
      expect(crews[0].members[1]).toMatchObject({
        status: 'missed',
        shippedHours: 0,
        approvedHours: 0,
      });
      expect(summary.discountHoursOwed).toBe(0);
    });

    it('is missed if a review after the date leaves someone short', async () => {
      approve(1);
      const last = ship(2);
      jest.setSystemTime(AFTER);
      pass(last, 69.9);
      const [mine] = (await service.adminList()).crews;
      expect(mine.status).toBe('missed');
      expect(mine.members.map((m) => m.status)).toEqual(['approved', 'missed']);
    });

    // see docs/data-scoping.md
    it('shows a silent reject to admins only, until a fine is taken', async () => {
      approve(1);
      Object.assign(ship(2), {
        approvalStatus: 'rejected',
        silentReject: true,
      });
      jest.setSystemTime(AFTER);
      const seen = async () => (await service.getMe(2)).pastCrews[0];
      expect(await seen()).toMatchObject({ status: 'in_review', fined: false });
      const { crews } = await service.adminList();
      expect(crews[0].status).toBe('missed');
      expect(crews[0].members[1]).toMatchObject({
        status: 'missed',
        hiddenReject: true,
        fined: true,
      });
      await service.adminSetFineTaken(99, 20, true);
      expect(await seen()).toMatchObject({
        status: 'missed',
        fined: true,
        fineTaken: true,
      });
    });
  });
});

describe('cleanCrewName', () => {
  it('never cuts a character in half', () => {
    expect(cleanCrewName(`${'a'.repeat(39)}🐟`)).toBe(`${'a'.repeat(39)}🐟`);
    expect(cleanCrewName(`${'a'.repeat(40)}🐟`)).toBe('a'.repeat(40));
    // 40 of what VARCHAR(40) counts, which is 80 in JavaScript
    expect(cleanCrewName('🐟'.repeat(50))).toBe('🐟'.repeat(40));
  });

  it('drops hidden characters, half characters and extra spaces', () => {
    expect(cleanCrewName('  Toasty\u200b \n Guppies\ud83d ')).toBe(
      'Toasty Guppies',
    );
    expect(cleanCrewName(`${'a'.repeat(39)} bc`)).toBe('a'.repeat(39));
  });
});
