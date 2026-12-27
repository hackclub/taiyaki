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
    if (key === 'OR') {
      return (want as Record<string, unknown>[]).some((w) => fits(row, w));
    }
    const have = (row as Record<string, unknown>)[key];
    if (want instanceof Date) {
      return have instanceof Date && have.getTime() === want.getTime();
    }
    if (want === null || typeof want !== 'object') return have === want;
    const { in: oneOf, lt } = want as { in?: unknown[]; lt?: Date };
    return oneOf ? oneOf.includes(have) : have instanceof Date && have < lt;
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
  lastCheckinAt: null,
  resultPostedAt: null,
  madeItPostedAt: null,
  members: userIds.map((userId): Member => ({
    id: userId * 10,
    crewId: 1,
    userId,
    joinedAt: new Date('2026-12-19T12:00:00Z'),
    leftAt: null,
    leftReason: null,
    lastNudgedAt: null,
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
  let posts: string[];
  let dms: string[];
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
    dm: (slackId: string) => Promise<boolean>;
  };

  const buy = (userId: number, createdAt = new Date('2026-12-28T12:00:00Z')) =>
    tickets.push({ userId, createdAt, refundedAt: null });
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
    posts = [];
    dms = [];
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
        updateMany: (args: Where & Data) => updateMany([crew], args),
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
      // no hours for anyone, and row locks are only written down
      $queryRaw: (sql: readonly string[], ...values: unknown[]) => {
        const [, table] = /FROM (\w+) WHERE .*/.exec(sql.join('?')) ?? [];
        if (sql.join('').includes('FOR UPDATE')) {
          const [id] = values as [number | { values: number[] }];
          const ids = typeof id === 'number' ? [id] : id.values;
          locks.push(`${table} ${ids.join(',')}`);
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
      dm: (slackId) => {
        if (fih.up) dms.push(slackId);
        return Promise.resolve(fih.up);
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

    it.each(['removed', 'admin'])(
      "doesn't take back someone whose leftReason is %s",
      async (leftReason) => {
        crew = crewOf([1, 2, 3]);
        Object.assign(memberOf(3), { leftAt: BEFORE, leftReason });
        await expect(
          service.join(3, { code: 'abcd2345', agreeToShare: true }),
        ).rejects.toThrow("You can't rejoin this crew");
        expect(crew.members).toHaveLength(3);
      },
    );

    it('takes back someone who left on their own', async () => {
      crew = crewOf([1, 2, 3]);
      Object.assign(memberOf(3), { leftAt: BEFORE, leftReason: 'left' });
      const me = await service.join(3, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(3);
    });
  });

  // Checked again inside the transaction, once nobody can buy one.
  describe('a ticket bought while someone is joining, leaving or being removed', () => {
    beforeEach(() => {
      buy(1);
      beforeTransaction = () => buy(2);
    });

    it('stops the join', async () => {
      await expect(
        service.join(3, { code: 'abcd2345', agreeToShare: true }),
      ).rejects.toThrow('already made it');
      expect(crew.members).toHaveLength(2);
    });

    it('stops the joiner, if it was theirs', async () => {
      beforeTransaction = () => buy(3);
      await expect(
        service.join(3, { code: 'abcd2345', agreeToShare: true }),
      ).rejects.toThrow('already have your Taiyaki Ticket');
      expect(crew.members).toHaveLength(2);
    });

    it('stops the leaver', async () => {
      await expect(service.leave(2)).rejects.toThrow('already made it');
      expect(memberOf(2).leftAt).toBeNull();
    });

    it('stops the removal', async () => {
      await expect(service.removeMember(1, 20)).rejects.toThrow(
        'already have their ticket',
      );
      expect(memberOf(2).leftAt).toBeNull();
    });
  });

  it('locks the crew, then its people and the joiner, lowest ID first', async () => {
    crew = crewOf([5, 2]);
    await service.join(3, { code: 'abcd2345', agreeToShare: true });
    expect(locks).toEqual(['crews 1', 'users 2,3,5']);

    locks = [];
    justJoined(5);
    await service.leave(5);
    expect(locks).toEqual(['crews 1', 'users 2,3,5']);
  });

  describe('leaving and removing', () => {
    it('posts once when two people remove the same person at once', async () => {
      crew = crewOf([1, 2, 3]);
      await Promise.all([
        service.removeMember(1, 30),
        service.removeMember(2, 30),
      ]);
      await service.announcementsSent();
      expect(dms).toEqual(['U3']);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toContain('player3 was removed');
    });

    it('posts once when someone clicks leave twice', async () => {
      crew = crewOf([1, 2, 3]);
      justJoined(3);
      await Promise.all([service.leave(3), service.leave(3)]);
      await service.announcementsSent();
      expect(posts).toHaveLength(1);
      expect(posts[0]).toContain('player3 left');
    });

    it("doesn't let two idle people remove each other", async () => {
      // the other one's removal of player 1 gets the crew's lock first
      beforeTransaction = () =>
        Object.assign(memberOf(1), { leftAt: BEFORE, leftReason: 'removed' });
      await expect(service.removeMember(1, 20)).rejects.toThrow(
        "You're not in that crew",
      );
      expect(memberOf(2).leftAt).toBeNull();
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
      expect(memberOf(2).leftReason).toBe('left');
    });

    it('lets someone on their own leave any time', async () => {
      justJoined(2);
      await service.leave(2);
      expect((await service.getMe(1)).crew.canLeave).toBe(true);
      await service.leave(1);
      expect(memberOf(1).leftReason).toBe('left');
    });

    it("doesn't let anyone leave a crew that has made it", async () => {
      buy(1);
      buy(2);
      justJoined(1);
      expect((await service.getMe(1)).crew.canLeave).toBe(false);
      await expect(service.leave(1)).rejects.toThrow('already made it');
      expect(memberOf(1).leftAt).toBeNull();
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
    buy(2, new Date('2026-12-28T12:34:56Z'));
    const { crew: mine } = await service.getMe(1);
    expect(mine.members[1].status).toBe('has_ticket');
    const json = JSON.stringify(mine);
    expect(json).not.toContain('12:34:56');
    expect(json).not.toContain('@example.com');
    expect(json).not.toContain('Real');
  });

  describe('announcements', () => {
    it("don't hold up the player, and go out in order", async () => {
      let answer: (channel: string) => void;
      const post = fih.postToGroup;
      fih.postToGroup = async (ids, text) => {
        await new Promise((r) => (answer = r));
        return post(ids, text);
      };
      const me = await service.join(3, {
        code: 'abcd2345',
        agreeToShare: true,
      });
      expect(me.crew.members).toHaveLength(3);
      expect(posts).toHaveLength(0);

      fih.postToGroup = post;
      justJoined(2);
      await service.leave(2);
      expect(posts).toHaveLength(0);

      answer('G1');
      await service.announcementsSent();
      expect(posts.map((p) => p.includes('just joined'))).toEqual([
        true,
        false,
      ]);
      expect(posts[1]).toContain('player2 left');
    });

    it('only log a failure, and the next one still goes out', async () => {
      const post = fih.postToGroup;
      fih.postToGroup = () => Promise.reject(new Error('boom'));
      await service.join(3, { code: 'abcd2345', agreeToShare: true });
      await service.announcementsSent();
      expect(warn).toHaveBeenCalledWith('Crew 1 announcement failed: boom');

      fih.postToGroup = post;
      await service.leave(3);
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

  describe('results', () => {
    it('waits for the Fih to be set up, then posts', async () => {
      buy(1);
      buy(2);
      fih.enabled = false;
      await service.postResults(BEFORE);
      expect(crew.madeItPostedAt).toBeNull();

      fih.enabled = true;
      await service.postResults(BEFORE);
      expect(posts).toHaveLength(1);
    });

    it('tries again next time if Slack refuses the post', async () => {
      buy(1);
      fih.up = false;
      await service.postResults(AFTER);
      expect(crew.resultPostedAt).toBeNull();

      fih.up = true;
      await service.postResults(AFTER);
      await service.postResults(AFTER);
      expect(posts).toHaveLength(1);
      expect(posts[0]).toContain("Time's up");
    });

    it('tries the DM to a crew that never formed again too', async () => {
      crew = crewOf([1]);
      fih.up = false;
      await service.postResults(CLOSED);
      fih.up = true;
      await service.postResults(CLOSED);
      await service.postResults(CLOSED);
      expect(dms).toEqual(['U1']);
    });

    it('posts once when two replicas run together', async () => {
      buy(1);
      buy(2);
      await Promise.all([
        service.postResults(BEFORE),
        service.postResults(BEFORE),
      ]);
      expect(posts).toHaveLength(1);
    });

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

  it('gives a nudge or check-in back if Slack refuses it', async () => {
    const lastWeek = new Date('2026-12-22T12:00:00Z');
    crew.lastCheckinAt = lastWeek;
    memberOf(1).lastNudgedAt = lastWeek;
    fih.up = false;
    expect(await service.sendNudges(BEFORE)).toBe(0);
    expect(await service.postCheckins(BEFORE)).toBe(0);
    expect(crew.lastCheckinAt).toEqual(lastWeek);
    expect(memberOf(1).lastNudgedAt).toEqual(lastWeek);
    expect(memberOf(2).lastNudgedAt).toBeNull();

    fih.up = true;
    expect(await service.sendNudges(BEFORE)).toBe(2);
    expect(await service.sendNudges(BEFORE)).toBe(0);
    expect(await service.postCheckins(BEFORE)).toBe(1);
    expect(await service.postCheckins(BEFORE)).toBe(0);
  });

  it('skips check-ins for a crew that made it or has one person left', async () => {
    await service.postCheckins(BEFORE);
    expect(posts).toHaveLength(1);

    crew.lastCheckinAt = null;
    buy(1);
    buy(2);
    expect(await service.postCheckins(BEFORE)).toBe(0);

    tickets = [];
    memberOf(2).leftAt = CLOSED;
    expect(await service.postCheckins(CLOSED)).toBe(0);
    expect(posts).toHaveLength(1);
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
      buy(1);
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
      buy(1);
      buy(2);
      jest.setSystemTime(AFTER);
      expect((await fines()).owing).toEqual([]);

      crew = crewOf([3]);
      expect((await fines()).owing).toEqual([]);
      expect((await service.getMe(3)).pastCrews[0]).toMatchObject({
        status: 'unformed',
        fined: false,
      });
    });

    it('is owed by whoever is removed after signup closes, not the one left', async () => {
      jest.setSystemTime(CLOSED);
      await service.removeMember(1, 20);
      expect((await fines()).owing).toEqual([2]);
      jest.advanceTimersByTime(60_000);
      await service.leave(1);
      expect((await fines()).owing).toEqual([2]);
      jest.setSystemTime(AFTER);
      expect((await fines()).owing).toEqual([2]);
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
      buy(1);
      buy(2);
      const { crews, summary } = await service.adminList();
      expect(crews[0].status).toBe('made_it');
      expect(crews[0].members.map((m) => m.discountOwed)).toEqual([true, true]);
      expect(summary.discountHoursOwed).toBe(10);
      await service.adminSetDiscountGiven(99, 10, true);
      expect(memberOf(1)).toMatchObject({ discountGivenById: 99 });
    });

    it('refuses to mark the same discount twice', async () => {
      buy(1);
      buy(2);
      await service.adminSetDiscountGiven(99, 10, true);
      await expect(
        service.adminSetDiscountGiven(98, 10, true),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(memberOf(1).discountGivenById).toBe(99);
    });

    it('keeps the result when a ticket is refunded after its discount is given', async () => {
      buy(1);
      buy(2);
      await service.adminSetDiscountGiven(99, 10, true);
      tickets[0].refundedAt = BEFORE;
      expect((await service.adminList()).crews[0].status).toBe('made_it');
      // the other one can still be given theirs, and bought again late is fine
      await service.adminSetDiscountGiven(99, 20, true);
      tickets[1].refundedAt = BEFORE;
      buy(1, AFTER);
      buy(2, AFTER);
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

    it('goes by the real ticket again after an undo', async () => {
      buy(1);
      buy(2);
      await service.adminSetDiscountGiven(99, 10, true);
      await service.adminSetDiscountGiven(99, 10, false);
      let list = await service.adminList();
      expect(list.crews[0].status).toBe('made_it');
      expect(list.summary.discountHoursOwed).toBe(10);

      await service.adminSetDiscountGiven(99, 10, true);
      tickets[0].refundedAt = BEFORE;
      await service.adminSetDiscountGiven(99, 10, false);
      list = await service.adminList();
      expect(list.crews[0].status).toBe('active');
      expect(list.summary.discountHoursOwed).toBe(0);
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
