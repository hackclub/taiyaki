import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { slackAvatarUrl } from '../user/avatar';
import {
  firstNameOrNull,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';
import { localDateOf, tzOffsetMinutesAt } from '../streaks/spans';
import { CrewSlackService } from './crew-slack.service';
import { CrewHours, crewHoursFor } from './crew-hours';
import {
  CREW_FLAME_SECONDS,
  CREW_IDLE_DAYS,
  CREW_MAX_SIZE,
  CREW_MIN_SIZE,
  CREW_NAME_MAX_LENGTH,
  CREW_NUDGE_AFTER_DAYS,
  CREW_TARGET_HOURS,
  CREW_TIERS,
  CrewMemberStatus,
  CrewStatus,
  CrewTier,
  FlameMember,
  addDaysYmd,
  crewStatus,
  flameStreak,
  isPastDeadline,
  isSignupOpen,
  litOn,
  matchQueue,
  memberStatus,
  randomCrewName,
  randomInviteCode,
  tierByKey,
} from './crew-rules';
import {
  checkinText,
  departureText,
  madeItText,
  nudgeText,
  removedDmText,
  resultText,
  unformedText,
  welcomeText,
} from './crew-messages';
import {
  CreateCrewDto,
  JoinCrewDto,
  JoinCrewQueueDto,
} from './dto/crew-request.dto';
import {
  CrewInviteResponse,
  CrewMeResponse,
  CrewResponse,
  CrewTierResponse,
  PastCrewResponse,
} from './dto/crew-response.dto';
import {
  AdminCrewMemberResponse,
  AdminCrewsResponse,
} from './dto/crew-admin-response.dto';

const DAY_MS = 86_400_000;

const MEMBER_USER = {
  userId: true,
  slackUserId: true,
  displayName: true,
  firstName: true,
  lastName: true,
  email: true,
  timezone: true,
  isFraud: true,
  isSus: true,
} satisfies Prisma.UserSelect;

const CREW_INCLUDE = {
  members: {
    include: { user: { select: MEMBER_USER } },
    orderBy: { joinedAt: 'asc' },
  },
} satisfies Prisma.CrewInclude;

type CrewRow = Prisma.CrewGetPayload<{ include: typeof CREW_INCLUDE }>;
type MemberRow = CrewRow['members'][number];

interface MemberView {
  member: MemberRow;
  hours: CrewHours;
  status: CrewMemberStatus;
  codedToday: boolean;
  daysCodedThisWeek: number;
  /** Coding in the last 7 local days, counting only 30-minute days. */
  weekSeconds: number;
  /** Local dates with 30+ minutes, recent ones. */
  days: Set<string>;
  todayYmd: string;
  removable: boolean;
}

interface CrewView {
  crew: CrewRow;
  tier: CrewTier;
  status: CrewStatus;
  /** Everyone still in the crew. */
  active: MemberView[];
  /** Everyone who has ever been in it, for the admin page. */
  all: MemberView[];
  flame: {
    streak: number;
    litToday: boolean;
    days: { date: string; lit: boolean }[];
  };
}

/**
 * Crews: 2–3 people commit to shipping 75 hours by a tier's date, and if all
 * of them make it, each gets that tier's discount off the ticket. Rules are
 * in crew-rules.ts, the Fih's messages in crew-messages.ts, and the whole
 * flow in docs/crew.md.
 */
@Injectable()
export class CrewService {
  private readonly logger = new Logger(CrewService.name);

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
    private fih: CrewSlackService,
  ) {}

  // --- reading ------------------------------------------------------------

  async getMe(userId: number): Promise<CrewMeResponse> {
    const now = new Date();
    const [user, memberships, queueEntry, youHours] = await Promise.all([
      this.prisma.user.findUnique({
        where: { userId },
        select: { hackatimeAccount: true, slackUserId: true },
      }),
      this.prisma.crewMember.findMany({
        where: { userId, leftAt: null },
        include: {
          crew: { select: { crewId: true, tier: true, formedAt: true } },
        },
        orderBy: { joinedAt: 'desc' },
      }),
      this.prisma.crewQueueEntry.findUnique({ where: { userId } }),
      crewHoursFor(this.prisma, [userId], now).then((m) => m.get(userId)),
    ]);

    const current = memberships.find((m) => this.isOngoingRow(m.crew, now));
    const pastIds = memberships
      .filter((m) => {
        const tier = tierByKey(m.crew.tier);
        return (
          m !== current &&
          !!m.crew.formedAt &&
          !!tier &&
          isPastDeadline(tier, now)
        );
      })
      .map((m) => m.crewId);

    const rows = await this.loadCrews([
      ...(current ? [current.crewId] : []),
      ...pastIds,
    ]);
    const views = await this.buildViews(rows, now);
    const names = await this.namesFor(
      views.flatMap((v) => v.active.map((m) => m.member.user)),
    );

    const currentView = current
      ? views.find((v) => v.crew.crewId === current.crewId)
      : null;
    const queueTier = queueEntry ? tierByKey(queueEntry.tier) : null;

    return {
      targetHours: CREW_TARGET_HOURS,
      minSize: CREW_MIN_SIZE,
      maxSize: CREW_MAX_SIZE,
      flameMinutes: CREW_FLAME_SECONDS / 60,
      tiers: CREW_TIERS.map((t) => this.tierResponse(t, now)),
      you: {
        trackedHours: youHours.tracked,
        shippedHours: youHours.shipped,
        approvedHours: youHours.approved,
        blockedReason: this.blockedReason(user, youHours, !!current),
      },
      queue:
        queueEntry && queueTier
          ? {
              tier: this.tierResponse(queueTier, now),
              since: queueEntry.createdAt.toISOString(),
            }
          : null,
      crew: currentView
        ? this.crewResponse(currentView, userId, names, now)
        : null,
      pastCrews: views
        .filter((v) => pastIds.includes(v.crew.crewId))
        .map((v): PastCrewResponse => {
          const mine = v.active.find((m) => m.member.userId === userId);
          return {
            crewId: v.crew.crewId,
            name: v.crew.name,
            tier: this.tierResponse(v.tier, now),
            status: v.status,
            discountGiven: !!mine?.member.discountGivenAt,
          };
        }),
    };
  }

  /** What an invite link shows before you join: name, tier and who's in it. */
  async invitePreview(code: string): Promise<CrewInviteResponse> {
    const crew = await this.prisma.crew.findUnique({
      where: { inviteCode: normalizeCode(code) },
      include: CREW_INCLUDE,
    });
    if (!crew)
      throw new NotFoundException('No crew has that code. Check the link?');
    const now = new Date();
    const [view] = await this.buildViews([crew], now);
    const names = await this.namesFor(view.active.map((m) => m.member.user));
    return {
      name: crew.name,
      tier: this.tierResponse(view.tier, now),
      status: view.status,
      members: view.active.map((m) => ({
        displayName: names(m.member.user),
        avatarUrl: slackAvatarUrl(m.member.user.slackUserId),
      })),
      full: view.active.length >= CREW_MAX_SIZE,
    };
  }

  // --- joining and leaving ------------------------------------------------

  async create(userId: number, dto: CreateCrewDto): Promise<CrewMeResponse> {
    const now = new Date();
    const tier = this.requireTier(dto.tier);
    await this.assertCanJoin(userId, tier, now);
    const name = cleanCrewName(dto.name) || randomCrewName();

    await this.prisma.$transaction(async (tx) => {
      await lockUsers(tx, [userId]);
      await this.assertNotInCrew(tx, userId, now);
      await tx.crew.create({
        data: {
          name,
          tier: tier.key,
          inviteCode: await uniqueInviteCode(tx),
          members: { create: { userId } },
        },
      });
      await tx.crewQueueEntry.deleteMany({ where: { userId } });
    });

    return this.getMe(userId);
  }

  async join(userId: number, dto: JoinCrewDto): Promise<CrewMeResponse> {
    const now = new Date();
    const found = await this.prisma.crew.findUnique({
      where: { inviteCode: normalizeCode(dto.code) },
    });
    if (!found)
      throw new NotFoundException('No crew has that code. Check the link?');
    const tier = this.requireTier(found.tier);
    await this.assertCanJoin(userId, tier, now);

    await this.prisma.$transaction(async (tx) => {
      await lockCrew(tx, found.crewId);
      await lockUsers(tx, [userId]);
      await this.assertNotInCrew(tx, userId, now);
      const crew = await tx.crew.findUniqueOrThrow({
        where: { crewId: found.crewId },
      });
      const active = await tx.crewMember.count({
        where: { crewId: crew.crewId, leftAt: null },
      });
      if (active === 0)
        throw new BadRequestException('That crew has broken up.');
      if (active >= CREW_MAX_SIZE)
        throw new ConflictException('That crew is full.');
      await tx.crewMember.create({ data: { crewId: crew.crewId, userId } });
      if (!crew.formedAt && active + 1 >= CREW_MIN_SIZE) {
        await tx.crew.update({
          where: { crewId: crew.crewId },
          data: { formedAt: now },
        });
      }
      await tx.crewQueueEntry.deleteMany({ where: { userId } });
    });

    await this.announceJoin(found.crewId, userId);
    return this.getMe(userId);
  }

  async leave(userId: number): Promise<CrewMeResponse> {
    const now = new Date();
    const membership = await this.currentMembership(userId, now);
    if (!membership) throw new NotFoundException("You're not in a crew.");
    const tier = this.requireTier(membership.crew.tier);

    await this.prisma.$transaction(async (tx) => {
      await lockCrew(tx, membership.crewId);
      await tx.crewMember.update({
        where: { id: membership.id },
        data: { leftAt: now, leftReason: 'left' },
      });
      await unformIfTooSmall(tx, membership.crewId, tier, now);
    });

    await this.announceDeparture(membership.crewId, userId, false);
    return this.getMe(userId);
  }

  /** Removes a crewmate who hasn't coded 30 minutes on any of the last 7 days. */
  async removeMember(
    userId: number,
    memberId: number,
  ): Promise<CrewMeResponse> {
    const now = new Date();
    const target = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
      include: {
        crew: { select: { crewId: true, tier: true, formedAt: true } },
      },
    });
    if (!target || target.leftAt)
      throw new NotFoundException('That crewmate is already gone.');
    if (target.userId === userId) {
      throw new BadRequestException('To leave the crew yourself, use leave.');
    }
    const mine = await this.prisma.crewMember.findFirst({
      where: { crewId: target.crewId, userId, leftAt: null },
    });
    if (!mine) throw new ForbiddenException("You're not in that crew.");
    if (!this.isOngoingRow(target.crew, now)) {
      throw new BadRequestException(
        "This crew's date has passed, so it can't change.",
      );
    }

    const [view] = await this.buildViews(
      await this.loadCrews([target.crewId]),
      now,
    );
    const targetView = view.active.find((m) => m.member.id === memberId);
    if (!targetView?.removable) {
      throw new BadRequestException(
        `You can only remove someone who hasn't coded ${CREW_FLAME_SECONDS / 60} minutes on any of the last ${CREW_IDLE_DAYS} days.`,
      );
    }
    const tier = view.tier;

    await this.prisma.$transaction(async (tx) => {
      await lockCrew(tx, target.crewId);
      await tx.crewMember.update({
        where: { id: memberId },
        data: { leftAt: now, leftReason: 'removed' },
      });
      await unformIfTooSmall(tx, target.crewId, tier, now);
    });

    const slackId = targetView.member.user.slackUserId;
    if (slackId) await this.fih.dm(slackId, removedDmText(view.crew.name));
    await this.announceDeparture(target.crewId, target.userId, true);
    return this.getMe(userId);
  }

  async rename(userId: number, rawName: string): Promise<CrewMeResponse> {
    const membership = await this.currentMembership(userId, new Date());
    if (!membership) throw new NotFoundException("You're not in a crew.");
    const name = cleanCrewName(rawName);
    if (!name) throw new BadRequestException('Give your crew a name.');
    await this.prisma.crew.update({
      where: { crewId: membership.crewId },
      data: { name },
    });
    return this.getMe(userId);
  }

  async joinQueue(
    userId: number,
    dto: JoinCrewQueueDto,
  ): Promise<CrewMeResponse> {
    const now = new Date();
    const tier = this.requireTier(dto.tier);
    await this.assertCanJoin(userId, tier, now);

    await this.prisma.$transaction(async (tx) => {
      await lockUsers(tx, [userId]);
      await this.assertNotInCrew(tx, userId, now);
      await tx.crewQueueEntry.upsert({
        where: { userId },
        create: { userId, tier: tier.key },
        update: { tier: tier.key, createdAt: now },
      });
    });

    // Match right away when there's already a good crew waiting.
    try {
      await this.runMatching(now, tier.key);
    } catch (err) {
      this.logger.warn(
        `Matching after a queue join failed: ${errMessage(err)}`,
      );
    }
    return this.getMe(userId);
  }

  async leaveQueue(userId: number): Promise<CrewMeResponse> {
    await this.prisma.crewQueueEntry.deleteMany({ where: { userId } });
    return this.getMe(userId);
  }

  // --- find me a crew -----------------------------------------------------

  /**
   * Turns the queue into crews (crew-rules.ts matchQueue) for every tier with
   * signup open, or just one. Returns how many crews it made.
   */
  async runMatching(now = new Date(), onlyTier?: string): Promise<number> {
    let made = 0;
    for (const tier of CREW_TIERS) {
      if (onlyTier && tier.key !== onlyTier) continue;
      if (!isSignupOpen(tier, now)) continue;

      const entries = await this.prisma.crewQueueEntry.findMany({
        where: { tier: tier.key },
        include: { user: { select: { userId: true, timezone: true } } },
      });
      if (entries.length < CREW_MIN_SIZE) continue;

      const hours = await crewHoursFor(
        this.prisma,
        entries.map((e) => e.userId),
        now,
      );
      const groups = matchQueue(
        entries.map((e) => ({
          userId: e.userId,
          trackedHours: hours.get(e.userId)?.tracked ?? 0,
          tzOffsetMinutes: e.user.timezone
            ? safeOffset(now, e.user.timezone)
            : null,
          waitingSince: e.createdAt,
        })),
        { now, signupClosesAt: tier.signupClosesAt },
      );

      for (const group of groups) {
        const crewId = await this.formMatchedCrew(group, tier, now);
        if (crewId) {
          made++;
          await this.announceJoin(crewId, null);
        }
      }
    }
    return made;
  }

  /** Makes one matched crew, unless someone in it got into a crew meanwhile. */
  private async formMatchedCrew(
    userIds: number[],
    tier: CrewTier,
    now: Date,
  ): Promise<number | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockUsers(tx, userIds);
        const still = await tx.crewQueueEntry.count({
          where: { userId: { in: userIds }, tier: tier.key },
        });
        if (still !== userIds.length) return null;
        for (const id of userIds) await this.assertNotInCrew(tx, id, now);
        const crew = await tx.crew.create({
          data: {
            name: randomCrewName(),
            tier: tier.key,
            matched: true,
            formedAt: now,
            inviteCode: await uniqueInviteCode(tx),
            members: { create: userIds.map((userId) => ({ userId })) },
          },
        });
        await tx.crewQueueEntry.deleteMany({
          where: { userId: { in: userIds } },
        });
        return crew.crewId;
      });
    } catch (err) {
      this.logger.warn(
        `Couldn't form a matched crew (${userIds.join(', ')}): ${errMessage(err)}`,
      );
      return null;
    }
  }

  // --- the Fih's scheduled posts --------------------------------------------

  /** Monday check-in in every running crew's group DM. */
  async postCheckins(now = new Date()): Promise<number> {
    if (!this.fih.enabled) return 0;
    const views = await this.runningCrewViews(now);
    let posted = 0;
    for (const v of views) {
      if (v.active.length === 0) continue;
      // once a week, even if this runs twice
      const claimed = await this.prisma.crew.updateMany({
        where: {
          crewId: v.crew.crewId,
          OR: [
            { lastCheckinAt: null },
            { lastCheckinAt: { lt: new Date(now.getTime() - 6 * DAY_MS) } },
          ],
        },
        data: { lastCheckinAt: now },
      });
      if (claimed.count === 0) continue;
      const members = v.active.filter((m) => m.member.user.slackUserId);
      const text = checkinText({
        crewName: v.crew.name,
        tier: v.tier,
        now,
        flameStreak: v.flame.streak,
        members: members.map((m) => ({
          slackId: m.member.user.slackUserId,
          trackedHours: m.hours.tracked,
          shippedHours: m.hours.shipped,
          daysCodedThisWeek: m.daysCodedThisWeek,
          weekHours: m.weekSeconds / 3600,
        })),
      });
      if (await this.postToCrew(v, text)) posted++;
    }
    return posted;
  }

  /**
   * A private DM to anyone in a running crew who hasn't had a 30-minute day
   * in the last 3, at most once every 3 days. Never posted to the group.
   */
  async sendNudges(now = new Date()): Promise<number> {
    if (!this.fih.enabled) return 0;
    const views = await this.runningCrewViews(now);
    let sent = 0;
    for (const v of views) {
      for (const m of v.active) {
        const slackId = m.member.user.slackUserId;
        if (!slackId) continue;
        if (
          now.getTime() - m.member.joinedAt.getTime() <
          CREW_NUDGE_AFTER_DAYS * DAY_MS
        )
          continue;
        let quiet = true;
        for (let i = 0; i <= CREW_NUDGE_AFTER_DAYS; i++) {
          if (m.days.has(addDaysYmd(m.todayYmd, -i))) quiet = false;
        }
        if (!quiet) continue;
        const claimed = await this.prisma.crewMember.updateMany({
          where: {
            id: m.member.id,
            OR: [
              { lastNudgedAt: null },
              {
                lastNudgedAt: {
                  lt: new Date(now.getTime() - CREW_NUDGE_AFTER_DAYS * DAY_MS),
                },
              },
            ],
          },
          data: { lastNudgedAt: now },
        });
        if (claimed.count === 0) continue;
        if (await this.fih.dm(slackId, nudgeText(v.crew.name))) sent++;
      }
    }
    return sent;
  }

  /**
   * After a tier's date: the result in each crew's group DM, and later a
   * "made it" post once every member's hours are approved. Also tells the
   * lone member of a crew that never formed before signup closed.
   */
  async postResults(now = new Date()): Promise<void> {
    const ended = CREW_TIERS.filter((t) => !isSignupOpen(t, now)).map(
      (t) => t.key,
    );
    if (ended.length === 0) return;
    const rows = await this.prisma.crew.findMany({
      where: {
        tier: { in: ended },
        OR: [
          { resultPostedAt: null },
          { madeItPostedAt: null, formedAt: { not: null } },
        ],
      },
      include: CREW_INCLUDE,
    });
    const views = await this.buildViews(rows, now);

    for (const v of views) {
      if (v.active.length === 0) continue;

      if (v.status === 'unformed' && !v.crew.resultPostedAt) {
        if (!(await this.claim(v.crew.crewId, 'resultPostedAt'))) continue;
        for (const m of v.active) {
          if (m.member.user.slackUserId) {
            await this.fih.dm(
              m.member.user.slackUserId,
              unformedText(v.crew.name, v.tier),
            );
          }
        }
        continue;
      }
      if (!isPastDeadline(v.tier, now) || !v.crew.formedAt) continue;

      if (!v.crew.resultPostedAt) {
        if (!(await this.claim(v.crew.crewId, 'resultPostedAt'))) continue;
        if (v.status === 'made_it')
          await this.claim(v.crew.crewId, 'madeItPostedAt');
        await this.postToCrew(
          v,
          resultText({ crewName: v.crew.name, tier: v.tier, status: v.status }),
        );
      } else if (v.status === 'made_it' && !v.crew.madeItPostedAt) {
        if (!(await this.claim(v.crew.crewId, 'madeItPostedAt'))) continue;
        await this.postToCrew(v, madeItText(v.crew.name, v.tier));
      }
    }
  }

  /** Sets a "posted" timestamp only if it's still empty; true if this call set it. */
  private async claim(
    crewId: number,
    field: 'resultPostedAt' | 'madeItPostedAt',
  ): Promise<boolean> {
    const res = await this.prisma.crew.updateMany({
      where: { crewId, [field]: null },
      data: { [field]: new Date() },
    });
    return res.count === 1;
  }

  private async runningCrewViews(now: Date): Promise<CrewView[]> {
    const running = CREW_TIERS.filter((t) => !isPastDeadline(t, now)).map(
      (t) => t.key,
    );
    if (running.length === 0) return [];
    const rows = await this.prisma.crew.findMany({
      where: { tier: { in: running }, formedAt: { not: null } },
      include: CREW_INCLUDE,
    });
    return this.buildViews(rows, now);
  }

  // --- admin --------------------------------------------------------------

  async adminList(): Promise<AdminCrewsResponse> {
    const now = new Date();
    const [rows, queue] = await Promise.all([
      this.prisma.crew.findMany({
        include: CREW_INCLUDE,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.crewQueueEntry.findMany({
        include: { user: { select: MEMBER_USER } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const views = (await this.buildViews(rows, now)).filter(
      (v) => v.all.length > 0,
    );
    const names = await this.namesFor([
      ...views.flatMap((v) => v.all.map((m) => m.member.user)),
      ...queue.map((q) => q.user),
    ]);
    const queueHours = await crewHoursFor(
      this.prisma,
      queue.map((q) => q.userId),
      now,
    );

    const giverIds = [
      ...new Set(
        views.flatMap((v) =>
          v.all
            .map((m) => m.member.discountGivenById)
            .filter((id): id is number => !!id),
        ),
      ),
    ];
    const givers = new Map(
      (
        await this.prisma.user.findMany({
          where: { userId: { in: giverIds } },
          select: { userId: true, firstName: true, lastName: true },
        })
      ).map((u) => [u.userId, `${u.firstName} ${u.lastName}`.trim()]),
    );

    let owed = 0;
    let given = 0;
    const crews = views.map((v) => {
      const members = v.all.map((m): AdminCrewMemberResponse => {
        const isActive = !m.member.leftAt;
        const discountOwed = v.status === 'made_it' && isActive;
        if (discountOwed && !m.member.discountGivenAt)
          owed += v.tier.discountHours;
        if (m.member.discountGivenAt) given += v.tier.discountHours;
        return {
          memberId: m.member.id,
          userId: m.member.userId,
          displayName: names(m.member.user),
          firstName: m.member.user.firstName,
          lastName: m.member.user.lastName,
          email: m.member.user.email,
          slackUserId: m.member.user.slackUserId,
          isFraud: m.member.user.isFraud,
          isSus: m.member.user.isSus,
          joinedAt: m.member.joinedAt.toISOString(),
          leftAt: m.member.leftAt?.toISOString() ?? null,
          leftReason: m.member.leftReason,
          trackedHours: m.hours.tracked,
          shippedHours: m.hours.shipped,
          approvedHours: m.hours.approved,
          pending: m.hours.pending,
          hiddenReject: m.hours.hiddenReject,
          status: m.status,
          discountOwed,
          discountGivenAt: m.member.discountGivenAt?.toISOString() ?? null,
          discountGivenBy: m.member.discountGivenById
            ? (givers.get(m.member.discountGivenById) ??
              `user ${m.member.discountGivenById}`)
            : null,
        };
      });
      return {
        crewId: v.crew.crewId,
        name: v.crew.name,
        tier: v.tier.key,
        tierName: v.tier.name,
        deadline: v.tier.deadline.toISOString(),
        discountHours: v.tier.discountHours,
        status: v.status,
        matched: v.crew.matched,
        inviteCode: v.crew.inviteCode,
        formedAt: v.crew.formedAt?.toISOString() ?? null,
        createdAt: v.crew.createdAt.toISOString(),
        slackChannelId: v.crew.slackChannelId,
        flameStreak: v.flame.streak,
        members,
      };
    });

    return {
      summary: {
        tiers: CREW_TIERS.map((t) => {
          const formed = views.filter(
            (v) => v.tier.key === t.key && v.crew.formedAt,
          );
          return {
            tier: t.key,
            name: t.name,
            deadline: t.deadline.toISOString(),
            signupClosesAt: t.signupClosesAt.toISOString(),
            discountHours: t.discountHours,
            crews: formed.length,
            members: formed.reduce((n, v) => n + v.active.length, 0),
            queued: queue.filter((q) => q.tier === t.key).length,
          };
        }),
        discountHoursOwed: owed,
        discountHoursGiven: given,
        fihEnabled: this.fih.enabled,
      },
      crews,
      queue: queue.map((q) => ({
        userId: q.userId,
        displayName: names(q.user),
        email: q.user.email,
        tier: q.tier,
        since: q.createdAt.toISOString(),
        trackedHours: queueHours.get(q.userId)?.tracked ?? 0,
      })),
    };
  }

  /**
   * Marks a member's discount as given (an admin added the hours by hand),
   * or takes the mark back. Only for members of a crew that made it.
   */
  async adminSetDiscountGiven(
    adminUserId: number,
    memberId: number,
    given: boolean,
  ): Promise<void> {
    const member = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
    });
    if (!member) throw new NotFoundException('Crew member not found');
    if (given) {
      const [view] = await this.buildViews(
        await this.loadCrews([member.crewId]),
        new Date(),
      );
      if (view.status !== 'made_it' || member.leftAt) {
        throw new BadRequestException(
          "This member isn't owed a discount: their crew hasn't made it.",
        );
      }
    }
    await this.prisma.crewMember.update({
      where: { id: memberId },
      data: given
        ? { discountGivenAt: new Date(), discountGivenById: adminUserId }
        : { discountGivenAt: null, discountGivenById: null },
    });
  }

  /** Takes someone out of a crew from the admin page. No Slack messages. */
  async adminRemoveMember(memberId: number): Promise<void> {
    const now = new Date();
    const member = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
      include: { crew: { select: { tier: true } } },
    });
    if (!member) throw new NotFoundException('Crew member not found');
    if (member.leftAt) return;
    const tier = this.requireTier(member.crew.tier);
    await this.prisma.$transaction(async (tx) => {
      await lockCrew(tx, member.crewId);
      await tx.crewMember.update({
        where: { id: memberId },
        data: { leftAt: now, leftReason: 'admin' },
      });
      await unformIfTooSmall(tx, member.crewId, tier, now);
    });
  }

  // --- building views -----------------------------------------------------

  private loadCrews(crewIds: number[]): Promise<CrewRow[]> {
    if (crewIds.length === 0) return Promise.resolve([] as CrewRow[]);
    return this.prisma.crew.findMany({
      where: { crewId: { in: crewIds } },
      include: CREW_INCLUDE,
    });
  }

  /**
   * Hours, statuses and the flame for each crew, batched: one hours query per
   * cutoff (each tier's date once it has passed, else now) and one activity
   * query for everyone.
   */
  private async buildViews(rows: CrewRow[], now: Date): Promise<CrewView[]> {
    const withTier = rows
      .map((crew) => ({ crew, tier: tierByKey(crew.tier) }))
      .filter((r): r is { crew: CrewRow; tier: CrewTier } => !!r.tier);
    if (withTier.length === 0) return [];

    const cutoffOf = (tier: CrewTier) =>
      isPastDeadline(tier, now) ? tier.deadline : now;

    // hours, grouped by cutoff
    const byCutoff = new Map<number, Set<number>>();
    for (const { crew, tier } of withTier) {
      const key = cutoffOf(tier).getTime();
      const set = byCutoff.get(key) ?? new Set<number>();
      for (const m of crew.members) set.add(m.userId);
      byCutoff.set(key, set);
    }
    const hours = new Map<string, CrewHours>();
    for (const [cutoff, ids] of byCutoff) {
      const res = await crewHoursFor(this.prisma, [...ids], new Date(cutoff));
      for (const [id, h] of res) hours.set(`${cutoff}:${id}`, h);
    }

    // 30-minute days, far enough back for the flame and the week
    const allIds = [
      ...new Set(
        withTier.flatMap(({ crew }) => crew.members.map((m) => m.userId)),
      ),
    ];
    const earliest = Math.min(
      ...withTier.map(({ crew }) =>
        (crew.formedAt ?? crew.createdAt).getTime(),
      ),
      now.getTime() - 8 * DAY_MS,
    );
    const since = new Date(
      Math.max(earliest - DAY_MS, now.getTime() - 120 * DAY_MS),
    );
    const activity = await this.prisma.userDailyActivity.findMany({
      where: {
        userId: { in: allIds },
        localDate: { gte: utcMidnight(since) },
        seconds: { gte: CREW_FLAME_SECONDS },
      },
      select: { userId: true, localDate: true, seconds: true },
    });
    const daysByUser = new Map<number, Map<string, number>>();
    for (const a of activity) {
      const map = daysByUser.get(a.userId) ?? new Map<string, number>();
      map.set(a.localDate.toISOString().slice(0, 10), a.seconds);
      daysByUser.set(a.userId, map);
    }

    return withTier.map(({ crew, tier }) => {
      const past = isPastDeadline(tier, now);
      const cutoff = cutoffOf(tier).getTime();
      const all = crew.members.map((member): MemberView => {
        const tz = member.user.timezone || 'UTC';
        const todayYmd = localDateOf(now.getTime() / 1000, tz);
        const dayMap =
          daysByUser.get(member.userId) ?? new Map<string, number>();
        let daysCodedThisWeek = 0;
        let weekSeconds = 0;
        for (let i = 0; i < 7; i++) {
          const s = dayMap.get(addDaysYmd(todayYmd, -i));
          if (s) {
            daysCodedThisWeek++;
            weekSeconds += s;
          }
        }
        const h = hours.get(`${cutoff}:${member.userId}`) ?? {
          tracked: 0,
          shipped: 0,
          approved: 0,
          pending: false,
          hiddenReject: false,
        };
        return {
          member,
          hours: h,
          status: memberStatus(h, past),
          codedToday: dayMap.has(todayYmd),
          daysCodedThisWeek,
          weekSeconds,
          days: new Set(dayMap.keys()),
          todayYmd,
          removable:
            !past &&
            !member.leftAt &&
            daysCodedThisWeek === 0 &&
            now.getTime() - member.joinedAt.getTime() >=
              CREW_IDLE_DAYS * DAY_MS,
        };
      });
      const active = all.filter((m) => !m.member.leftAt);
      const status = crewStatus({
        tier,
        formed: !!crew.formedAt,
        now,
        memberStatuses: active.map((m) => m.status),
      });
      return {
        crew,
        tier,
        status,
        active,
        all,
        flame: this.flameFor(crew, active, now),
      };
    });
  }

  private flameFor(
    crew: CrewRow,
    active: MemberView[],
    now: Date,
  ): CrewView['flame'] {
    const todayYmd = active.length
      ? active.map((m) => m.todayYmd).sort()[0]
      : now.toISOString().slice(0, 10);
    const lastWeek = Array.from({ length: 7 }, (_, i) =>
      addDaysYmd(todayYmd, i - 6),
    );
    if (!crew.formedAt || active.length === 0) {
      return {
        streak: 0,
        litToday: false,
        days: lastWeek.map((date) => ({ date, lit: false })),
      };
    }
    const startYmd = crew.formedAt.toISOString().slice(0, 10);
    const members: FlameMember[] = active.map((m) => ({
      joinedYmd: localDateOf(
        m.member.joinedAt.getTime() / 1000,
        m.member.user.timezone || 'UTC',
      ),
      days: m.days,
    }));
    return {
      streak: flameStreak(members, startYmd, todayYmd),
      litToday: litOn(members, todayYmd),
      days: lastWeek.map((date) => ({
        date,
        lit: date >= startYmd && litOn(members, date),
      })),
    };
  }

  // --- responses ----------------------------------------------------------

  private tierResponse(tier: CrewTier, now: Date): CrewTierResponse {
    return {
      key: tier.key,
      name: tier.name,
      discountHours: tier.discountHours,
      deadline: tier.deadline.toISOString(),
      signupClosesAt: tier.signupClosesAt.toISOString(),
      signupOpen: isSignupOpen(tier, now),
    };
  }

  private crewResponse(
    view: CrewView,
    viewerId: number,
    names: (u: MemberRow['user']) => string | null,
    now: Date,
  ): CrewResponse {
    return {
      crewId: view.crew.crewId,
      name: view.crew.name,
      tier: this.tierResponse(view.tier, now),
      status: view.status,
      matched: view.crew.matched,
      inviteCode: view.crew.inviteCode,
      canInvite:
        isSignupOpen(view.tier, now) && view.active.length < CREW_MAX_SIZE,
      members: view.active.map((m) => ({
        memberId: m.member.id,
        displayName: names(m.member.user),
        avatarUrl: slackAvatarUrl(m.member.user.slackUserId),
        isYou: m.member.userId === viewerId,
        joinedAt: m.member.joinedAt.toISOString(),
        trackedHours: m.hours.tracked,
        shippedHours: m.hours.shipped,
        approvedHours: m.hours.approved,
        status: m.status,
        codedToday: m.codedToday,
        daysCodedThisWeek: m.daysCodedThisWeek,
        removable: m.removable && m.member.userId !== viewerId,
      })),
      flame: view.flame,
      groupDm: this.fih.enabled,
    };
  }

  /** Display names as explore shows them: profile name, Slack name, first name. */
  private async namesFor(
    users: {
      displayName: string | null;
      slackUserId: string | null;
      firstName: string | null;
    }[],
  ): Promise<
    (u: {
      displayName: string | null;
      slackUserId: string | null;
      firstName: string | null;
    }) => string | null
  > {
    const slackNames = await this.slack.getDisplayNames(
      slackIdsNeedingNames(users),
    );
    return (u) =>
      resolveDisplayName(u, slackNames, firstNameOrNull(u.firstName));
  }

  // --- rules and helpers ----------------------------------------------------

  private requireTier(key: string): CrewTier {
    const tier = tierByKey(key);
    if (!tier) throw new BadRequestException('Unknown crew tier');
    return tier;
  }

  private isOngoingRow(
    crew: { tier: string; formedAt: Date | null },
    now: Date,
  ): boolean {
    const tier = tierByKey(crew.tier);
    if (!tier) return false;
    return crew.formedAt ? !isPastDeadline(tier, now) : isSignupOpen(tier, now);
  }

  private async currentMembership(userId: number, now: Date) {
    const memberships = await this.prisma.crewMember.findMany({
      where: { userId, leftAt: null },
      include: {
        crew: {
          select: { crewId: true, tier: true, formedAt: true, name: true },
        },
      },
    });
    return memberships.find((m) => this.isOngoingRow(m.crew, now)) ?? null;
  }

  /** Why someone can't start or join a crew at all right now; null if they can. */
  private blockedReason(
    user: {
      hackatimeAccount: string | null;
      slackUserId: string | null;
    } | null,
    hours: CrewHours,
    inCrew: boolean,
  ): string | null {
    if (!user) return 'Account not found';
    if (inCrew) return "You're already in a crew.";
    if (!user.hackatimeAccount)
      return 'Link Hackatime first, so your crew can see your hours.';
    if (!user.slackUserId)
      return 'Your account needs a linked Slack account for the crew group DM.';
    if (hours.shipped >= CREW_TARGET_HOURS) {
      return `You've already shipped ${CREW_TARGET_HOURS} hours, so a crew can't take you any further. Nice work!`;
    }
    return null;
  }

  private async assertCanJoin(
    userId: number,
    tier: CrewTier,
    now: Date,
  ): Promise<void> {
    if (!isSignupOpen(tier, now)) {
      throw new BadRequestException(
        `Signup for the ${tier.name} tier has closed.`,
      );
    }
    const [user, hours] = await Promise.all([
      this.prisma.user.findUnique({
        where: { userId },
        select: { hackatimeAccount: true, slackUserId: true },
      }),
      crewHoursFor(this.prisma, [userId], now).then((m) => m.get(userId)),
    ]);
    const reason = this.blockedReason(user, hours, false);
    if (reason) throw new BadRequestException(reason);
  }

  /** Inside a transaction that holds the user's lock. */
  private async assertNotInCrew(
    tx: Prisma.TransactionClient,
    userId: number,
    now: Date,
  ): Promise<void> {
    const memberships = await tx.crewMember.findMany({
      where: { userId, leftAt: null },
      include: { crew: { select: { tier: true, formedAt: true } } },
    });
    if (memberships.some((m) => this.isOngoingRow(m.crew, now))) {
      throw new ConflictException("You're already in a crew.");
    }
  }

  // --- the Fih, on joins and departures ---------------------------------------

  private async postToCrew(view: CrewView, text: string): Promise<boolean> {
    const ids = view.active
      .map((m) => m.member.user.slackUserId)
      .filter(Boolean);
    const channel = await this.fih.postToGroup(ids, text);
    if (channel && channel !== view.crew.slackChannelId) {
      await this.prisma.crew.update({
        where: { crewId: view.crew.crewId },
        data: { slackChannelId: channel },
      });
    }
    return !!channel;
  }

  /** Welcomes a crew once it has 2+ members: on forming, and to the new group when someone joins. */
  private async announceJoin(
    crewId: number,
    joinedUserId: number | null,
  ): Promise<void> {
    if (!this.fih.enabled) return;
    try {
      const [view] = await this.buildViews(
        await this.loadCrews([crewId]),
        new Date(),
      );
      if (!view || view.active.length < CREW_MIN_SIZE) return;
      const slackIds = view.active
        .map((m) => m.member.user.slackUserId)
        .filter(Boolean);
      const joined = view.active.find((m) => m.member.userId === joinedUserId);
      const isThird = view.active.length > CREW_MIN_SIZE;
      await this.postToCrew(
        view,
        welcomeText({
          crewName: view.crew.name,
          tier: view.tier,
          slackIds,
          joinedSlackId: isThird
            ? (joined?.member.user.slackUserId ?? undefined)
            : undefined,
        }),
      );
    } catch (err) {
      this.logger.warn(`Crew ${crewId} welcome failed: ${errMessage(err)}`);
    }
  }

  private async announceDeparture(
    crewId: number,
    leaverId: number,
    removed: boolean,
  ): Promise<void> {
    if (!this.fih.enabled) return;
    try {
      const now = new Date();
      const [view] = await this.buildViews(await this.loadCrews([crewId]), now);
      if (!view || view.active.length === 0) return;
      const leaver = view.all.find((m) => m.member.userId === leaverId);
      const names = await this.namesFor(leaver ? [leaver.member.user] : []);
      await this.postToCrew(
        view,
        departureText({
          crewName: view.crew.name,
          name: (leaver && names(leaver.member.user)) || 'A crewmate',
          removed,
          remaining: view.active.length,
          canInvite:
            isSignupOpen(view.tier, now) && view.active.length < CREW_MAX_SIZE,
        }),
      );
    } catch (err) {
      this.logger.warn(
        `Crew ${crewId} departure post failed: ${errMessage(err)}`,
      );
    }
  }
}

// --- module helpers ---------------------------------------------------------

async function lockUsers(
  tx: Prisma.TransactionClient,
  userIds: number[],
): Promise<void> {
  // in a fixed order, so two transactions locking the same people can't deadlock
  const ids = [...new Set(userIds)].sort((a, b) => a - b);
  await tx.$queryRaw`SELECT user_id FROM users WHERE user_id IN (${Prisma.join(ids)}) ORDER BY user_id FOR UPDATE`;
}

async function lockCrew(
  tx: Prisma.TransactionClient,
  crewId: number,
): Promise<void> {
  await tx.$queryRaw`SELECT crew_id FROM crews WHERE crew_id = ${crewId} FOR UPDATE`;
}

/** Before signup closes, a crew that drops below 2 is back to forming. */
async function unformIfTooSmall(
  tx: Prisma.TransactionClient,
  crewId: number,
  tier: CrewTier,
  now: Date,
): Promise<void> {
  if (!isSignupOpen(tier, now)) return;
  const active = await tx.crewMember.count({ where: { crewId, leftAt: null } });
  if (active < CREW_MIN_SIZE) {
    await tx.crew.update({ where: { crewId }, data: { formedAt: null } });
  }
}

async function uniqueInviteCode(tx: Prisma.TransactionClient): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = randomInviteCode();
    const taken = await tx.crew.findUnique({
      where: { inviteCode: code },
      select: { crewId: true },
    });
    if (!taken) return code;
  }
  throw new ConflictException("Couldn't make an invite code. Try again.");
}

function normalizeCode(code: string): string {
  return (code ?? '').trim().toLowerCase();
}

/** Tidies a crew name: one line, no hidden characters, at most 40 characters. */
export function cleanCrewName(raw: string | null | undefined): string {
  return (raw ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CREW_NAME_MAX_LENGTH);
}

function utcMidnight(d: Date): Date {
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

function safeOffset(now: Date, tz: string): number | null {
  try {
    return tzOffsetMinutesAt(now.getTime(), tz);
  } catch {
    return null;
  }
}

function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === 'string' ? err : 'unknown error';
}
