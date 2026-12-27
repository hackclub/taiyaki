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
import { BalanceService } from '../balance/balance.service';
import { SlackService } from '../slack/slack.service';
import { slackAvatarUrl } from '../user/avatar';
import {
  firstNameOrNull,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';
import { localDateOf } from '../streaks/spans';
import { CrewSlackService } from './crew-slack.service';
import { CrewHours, crewHoursFor } from './crew-hours';
import { ticketsFor } from './crew-tickets';
import {
  CREW_FINE_HOURS,
  CREW_FLAME_SECONDS,
  CREW_IDLE_DAYS,
  CREW_LEAVE_HOURS,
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
  canLeave,
  crewStatus,
  flameStreak,
  isOngoing,
  isPastDeadline,
  isSignupOpen,
  leaveBy,
  litOn,
  memberStatus,
  owesFine,
  randomCrewName,
  randomInviteCode,
  ticketCounts,
  ticketItemId,
  tierByKey,
} from './crew-rules';
import {
  checkinText,
  departureText,
  madeItText,
  missedText,
  nudgeText,
  removedDmText,
  unformedText,
  welcomeText,
} from './crew-messages';
import { CreateCrewDto, JoinCrewDto } from './dto/crew-request.dto';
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

const HAS_TICKET =
  "You already have your Taiyaki Ticket, so you don't need a crew. See you in Osaka!";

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
  /** Set even when they bought it after the date, so admins can see that. */
  ticketBoughtAt: Date | null;
  status: CrewMemberStatus;
  codedToday: boolean;
  daysCodedThisWeek: number;
  /** Coding in the last 7 local days, counting only 30-minute days. */
  weekSeconds: number;
  /** Local dates with 30+ minutes, recent ones. */
  days: Set<string>;
  todayYmd: string;
  removable: boolean;
  /** They owe the fine, whether or not it's been taken (see owesFine). */
  fined: boolean;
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
 * Crews: 2–3 people commit to buying the Taiyaki Ticket by a tier's date, and
 * if all of them do, each gets that tier's discount; if not, each gets a fine.
 * An organizer gives discounts and takes fines by hand: nothing here touches
 * prices, balances or transactions.
 * Rules are in crew-rules.ts, the Fih's messages in crew-messages.ts, and the
 * whole flow in docs/crew.md.
 */
@Injectable()
export class CrewService {
  private readonly logger = new Logger(CrewService.name);
  /** Each crew's announcements still going out: the last one in its line. */
  private readonly announcing = new Map<number, Promise<void>>();

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
    private fih: CrewSlackService,
    private balance: BalanceService,
  ) {}

  // --- reading ------------------------------------------------------------

  async getMe(userId: number): Promise<CrewMeResponse> {
    const now = new Date();
    const [user, memberships, youHours, hasTicket, spend] = await Promise.all([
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
      crewHoursFor(this.prisma, [userId], now).then((m) => m.get(userId)),
      ticketsFor(this.prisma, [userId]).then((m) => m.has(userId)),
      this.balance.getUserBalance(userId),
    ]);

    const current = memberships.find((m) => this.isOngoingRow(m.crew, now));
    // Includes crews that never got a second member, so theirs doesn't just
    // disappear when signup closes.
    const pastIds = memberships
      .filter(
        (m) =>
          m !== current &&
          !!tierByKey(m.crew.tier) &&
          !this.isOngoingRow(m.crew, now),
      )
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

    return {
      targetHours: CREW_TARGET_HOURS,
      fineHours: CREW_FINE_HOURS,
      leaveHours: CREW_LEAVE_HOURS,
      minSize: CREW_MIN_SIZE,
      maxSize: CREW_MAX_SIZE,
      flameMinutes: CREW_FLAME_SECONDS / 60,
      ticketItemId: ticketItemId(),
      tiers: CREW_TIERS.map((t) => this.tierResponse(t, now)),
      you: {
        trackedHours: youHours.tracked,
        shippedHours: youHours.shipped,
        approvedHours: youHours.approved,
        hoursToSpend: spend.balance,
        blockedReason: this.blockedReason(user, hasTicket, !!current),
        hasTicket,
      },
      crew: currentView
        ? this.crewResponse(currentView, current, names, now)
        : null,
      // in the order they joined them, latest first
      pastCrews: pastIds
        .map((id) => views.find((v) => v.crew.crewId === id))
        .map((v): PastCrewResponse => {
          const mine = v.active.find((m) => m.member.userId === userId);
          return {
            crewId: v.crew.crewId,
            name: v.crew.name,
            tier: this.tierResponse(v.tier, now),
            status: v.status,
            discountGiven: !!mine?.member.discountGivenAt,
            fined: !!mine?.fined,
            fineTaken: !!mine?.member.fineTakenAt,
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
      await this.assertFree(tx, userId, now);
      await tx.crew.create({
        data: {
          name,
          tier: tier.key,
          inviteCode: await uniqueInviteCode(tx),
          members: { create: { userId } },
        },
      });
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

    const { crewId } = found;
    await this.prisma.$transaction(async (tx) => {
      const crew = await this.lockForChange(tx, crewId, tier, now, userId);
      await this.assertFree(tx, userId, now);
      // The invite link still works for someone who was removed, so say no here.
      const removed = await tx.crewMember.findFirst({
        where: { crewId, userId, leftReason: { in: ['removed', 'admin'] } },
      });
      if (removed) {
        throw new ForbiddenException(
          "You can't rejoin this crew, but you can start your own or join another one.",
        );
      }
      const active = crew.members.length;
      if (active === 0)
        throw new BadRequestException('That crew has broken up.');
      if (crew.madeIt) {
        throw new ConflictException(
          "That crew already made it, so it isn't taking anyone new.",
        );
      }
      if (active >= CREW_MAX_SIZE)
        throw new ConflictException('That crew is full.');
      await tx.crewMember.create({ data: { crewId, userId } });
      if (!crew.formed && active + 1 >= CREW_MIN_SIZE) {
        await tx.crew.update({ where: { crewId }, data: { formedAt: now } });
      }
    });

    this.announce(crewId, () => this.postWelcome(crewId, userId));
    return this.getMe(userId);
  }

  async leave(userId: number): Promise<CrewMeResponse> {
    const now = new Date();
    const membership = await this.currentMembership(userId, now);
    if (!membership) throw new NotFoundException("You're not in a crew.");
    const { id, crewId, joinedAt } = membership;
    const tier = this.requireTier(membership.crew.tier);

    const left = await this.prisma.$transaction(async (tx) => {
      const crew = await this.lockForChange(tx, crewId, tier, now);
      // a second click: the first one already took them out
      if (!crew.members.some((m) => m.id === id)) return false;
      // Leaving now could drop the crew to one person and cost the other the
      // discount, or give up your own without meaning to.
      if (crew.madeIt) {
        throw new BadRequestException(
          "Your crew already made it, so it can't change now.",
        );
      }
      if (!canLeave({ joinedAt, size: crew.members.length, now })) {
        throw new BadRequestException(
          `You can only leave a crew in your first ${CREW_LEAVE_HOURS} hours in it.`,
        );
      }
      if (!(await takeOut(tx, id, 'left', now))) return false;
      await unformIfTooSmall(tx, crewId, tier, now);
      return true;
    });

    if (left) {
      this.announce(crewId, () => this.postDeparture(crewId, userId, false));
    }
    return this.getMe(userId);
  }

  /**
   * Removes a crewmate who hasn't coded 30 minutes on any of the last 7 days.
   * Never one who has their ticket, so a crew that made it can't change.
   */
  async removeMember(
    userId: number,
    memberId: number,
  ): Promise<CrewMeResponse> {
    const now = new Date();
    const target = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
      include: {
        crew: { select: { tier: true, formedAt: true, name: true } },
        user: { select: { slackUserId: true } },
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

    const { crewId } = target;
    const tier = this.requireTier(target.crew.tier);

    const [view] = await this.buildViews(await this.loadCrews([crewId]), now);
    const targetView = view.active.find((m) => m.member.id === memberId);
    // Whether they have a ticket, or are already gone, is settled below.
    if (
      targetView &&
      targetView.status !== 'has_ticket' &&
      !targetView.removable
    ) {
      throw new BadRequestException(
        `You can only remove someone who hasn't coded ${CREW_FLAME_SECONDS / 60} minutes on any of the last ${CREW_IDLE_DAYS} days.`,
      );
    }

    const removed = await this.prisma.$transaction(async (tx) => {
      const { members } = await this.lockForChange(tx, crewId, tier, now);
      // two idle people can't remove each other
      if (!members.some((m) => m.userId === userId))
        throw new ForbiddenException("You're not in that crew.");
      if (members.find((m) => m.id === memberId)?.hasTicket) {
        throw new BadRequestException(
          "They already have their ticket, so they can't be removed.",
        );
      }
      if (!(await takeOut(tx, memberId, 'removed', now))) return false;
      await unformIfTooSmall(tx, crewId, tier, now);
      return true;
    });

    if (removed) {
      this.announce(crewId, async () => {
        await this.fih.dm(
          target.user.slackUserId,
          removedDmText(target.crew.name, !isSignupOpen(tier, now)),
        );
        await this.postDeparture(crewId, target.userId, true);
      });
    }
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

  // --- the Fih's scheduled posts --------------------------------------------
  //
  // Each post claims its timestamp before it goes out, so two runs at once
  // can't both send it, and gives the claim back if Slack didn't take it, so
  // the next run tries again. Each claim covers one message (one group DM, or
  // one person's DM), so a retry never repeats something that went through.
  // The exception is a message Slack posted but took over 5 seconds to
  // confirm: that one can go out twice, which beats never hearing a result.

  /** Monday check-in in every running crew's group DM. */
  async postCheckins(now = new Date()): Promise<number> {
    if (!this.fih.enabled) return 0;
    const views = await this.runningCrewViews(now);
    let posted = 0;
    for (const v of views) {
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
          status: m.status,
          trackedHours: m.hours.tracked,
          shippedHours: m.hours.shipped,
          daysCodedThisWeek: m.daysCodedThisWeek,
          weekHours: m.weekSeconds / 3600,
        })),
      });
      if (await this.postToCrew(v, text)) {
        posted++;
        continue;
      }
      await this.prisma.crew.updateMany({
        where: { crewId: v.crew.crewId, lastCheckinAt: now },
        data: { lastCheckinAt: v.crew.lastCheckinAt },
      });
    }
    return posted;
  }

  /**
   * A private DM to anyone in a running crew who hasn't had a 30-minute day
   * in the last 3, at most once every 3 days. Never posted to the group, and
   * never to someone who has their ticket: they're done.
   */
  async sendNudges(now = new Date()): Promise<number> {
    if (!this.fih.enabled) return 0;
    const views = await this.runningCrewViews(now);
    let sent = 0;
    for (const v of views) {
      for (const m of v.active) {
        const slackId = m.member.user.slackUserId;
        if (!slackId || m.status === 'has_ticket') continue;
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
        if (await this.fih.dm(slackId, nudgeText(v.crew.name))) {
          sent++;
          continue;
        }
        await this.prisma.crewMember.updateMany({
          where: { id: m.member.id, lastNudgedAt: now },
          data: { lastNudgedAt: m.member.lastNudgedAt },
        });
      }
    }
    return sent;
  }

  /**
   * Each crew's result in its group DM: "made it" as soon as everyone has a
   * ticket, or the miss once the date has passed. Also tells the lone member
   * of a crew that never formed before signup closed.
   */
  async postResults(now = new Date()): Promise<void> {
    if (!this.fih.enabled) return;
    const rows = await this.prisma.crew.findMany({
      where: {
        tier: { in: CREW_TIERS.map((t) => t.key) },
        madeItPostedAt: null,
      },
      include: CREW_INCLUDE,
    });
    const views = await this.buildViews(rows, now);

    for (const v of views) {
      const { crewId, name, resultPostedAt } = v.crew;
      if (v.active.length === 0) continue;

      // Even after a miss: an admin taking someone out can turn it around.
      if (v.status === 'made_it') {
        await this.postOnce(crewId, 'madeItPostedAt', () =>
          this.postToCrew(v, madeItText(name, v.tier)),
        );
      } else if (v.status === 'missed' && !resultPostedAt) {
        await this.postOnce(crewId, 'resultPostedAt', () =>
          this.postToCrew(v, missedText(name, v.tier, v.active.length)),
        );
      } else if (v.status === 'unformed' && !resultPostedAt) {
        // only ever one person: a second would have formed it
        const { slackUserId } = v.active[0].member.user;
        await this.postOnce(crewId, 'resultPostedAt', () =>
          this.fih.dm(slackUserId, unformedText(name, v.tier)),
        );
      }
    }
  }

  /**
   * Sends a crew's result if nobody has yet. madeItPostedAt is the "made it"
   * post, resultPostedAt the miss or the never-formed DM. A crew told it made
   * it is never told it missed.
   */
  private async postOnce(
    crewId: number,
    field: 'resultPostedAt' | 'madeItPostedAt',
    send: () => Promise<boolean>,
  ): Promise<void> {
    const claimedAt = new Date();
    const claimed = await this.prisma.crew.updateMany({
      where: { crewId, madeItPostedAt: null, [field]: null },
      data: { [field]: claimedAt },
    });
    if (claimed.count === 0 || (await send())) return;
    await this.prisma.crew.updateMany({
      where: { crewId, [field]: claimedAt },
      data: { [field]: null },
    });
  }

  /**
   * Crews that still have something to do: their date hasn't passed, someone
   * still needs a ticket, and there are enough people left to make it.
   */
  private async runningCrewViews(now: Date): Promise<CrewView[]> {
    const running = CREW_TIERS.filter((t) => !isPastDeadline(t, now)).map(
      (t) => t.key,
    );
    if (running.length === 0) return [];
    const rows = await this.prisma.crew.findMany({
      where: { tier: { in: running }, formedAt: { not: null } },
      include: CREW_INCLUDE,
    });
    return (await this.buildViews(rows, now)).filter(
      (v) => v.status === 'active' && v.active.length >= CREW_MIN_SIZE,
    );
  }

  // --- admin --------------------------------------------------------------

  async adminList(): Promise<AdminCrewsResponse> {
    const now = new Date();
    const rows = await this.prisma.crew.findMany({
      include: CREW_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    const views = (await this.buildViews(rows, now)).filter(
      (v) => v.all.length > 0,
    );
    const names = await this.namesFor(
      views.flatMap((v) => v.all.map((m) => m.member.user)),
    );

    // who marked each discount given and each fine taken
    const adminIds = [
      ...new Set(
        views.flatMap((v) =>
          v.all
            .flatMap((m) => [
              m.member.discountGivenById,
              m.member.fineTakenById,
            ])
            .filter((id): id is number => !!id),
        ),
      ),
    ];
    const admins = new Map(
      (
        await this.prisma.user.findMany({
          where: { userId: { in: adminIds } },
          select: { userId: true, firstName: true, lastName: true },
        })
      ).map((u) => [u.userId, `${u.firstName} ${u.lastName}`.trim()]),
    );
    const adminName = (id: number | null) =>
      id ? (admins.get(id) ?? `user ${id}`) : null;

    let owed = 0;
    let given = 0;
    let finesOwed = 0;
    let finesTaken = 0;
    const crews = views.map((v) => {
      const members = v.all.map((m): AdminCrewMemberResponse => {
        const isActive = !m.member.leftAt;
        const discountOwed = v.status === 'made_it' && isActive;
        if (discountOwed && !m.member.discountGivenAt)
          owed += v.tier.discountHours;
        if (m.member.discountGivenAt) given += v.tier.discountHours;
        if (m.member.fineTakenAt) finesTaken += CREW_FINE_HOURS;
        else if (m.fined) finesOwed += CREW_FINE_HOURS;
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
          ticketBoughtAt: m.ticketBoughtAt?.toISOString() ?? null,
          discountOwed,
          discountGivenAt: m.member.discountGivenAt?.toISOString() ?? null,
          discountGivenBy: adminName(m.member.discountGivenById),
          fined: m.fined,
          fineTakenAt: m.member.fineTakenAt?.toISOString() ?? null,
          fineTakenBy: adminName(m.member.fineTakenById),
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
          };
        }),
        discountHoursOwed: owed,
        discountHoursGiven: given,
        fineHours: CREW_FINE_HOURS,
        fineHoursOwed: finesOwed,
        fineHoursTaken: finesTaken,
        fihEnabled: this.fih.enabled,
      },
      crews,
    };
  }

  /**
   * Records that an organizer gave a member their discount by hand, or takes
   * the mark back. Only a record: it changes no price or balance. Only for
   * members of a crew that made it. Once marked, a member counts as having
   * their ticket even if it's refunded, until the mark is taken back.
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
    if (!given) {
      await this.prisma.crewMember.update({
        where: { id: memberId },
        data: { discountGivenAt: null, discountGivenById: null },
      });
      return;
    }
    const [view] = await this.buildViews(
      await this.loadCrews([member.crewId]),
      new Date(),
    );
    if (view.status !== 'made_it' || member.leftAt) {
      throw new BadRequestException(
        "This member isn't owed a discount: their crew hasn't made it.",
      );
    }
    const marked = await this.prisma.crewMember.updateMany({
      where: { id: memberId, discountGivenAt: null },
      data: { discountGivenAt: new Date(), discountGivenById: adminUserId },
    });
    if (marked.count === 0) {
      throw new ConflictException(
        "Someone already marked this discount given. Check they didn't get it twice.",
      );
    }
  }

  /**
   * Records that an organizer took a member's fine by hand, or takes the mark
   * back. Only a record, like the discount's: it changes no balance.
   */
  async adminSetFineTaken(
    adminUserId: number,
    memberId: number,
    taken: boolean,
  ): Promise<void> {
    const member = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
    });
    if (!member) throw new NotFoundException('Crew member not found');
    if (!taken) {
      await this.prisma.crewMember.update({
        where: { id: memberId },
        data: { fineTakenAt: null, fineTakenById: null },
      });
      return;
    }
    const [view] = await this.buildViews(
      await this.loadCrews([member.crewId]),
      new Date(),
    );
    if (!view.all.find((m) => m.member.id === memberId)?.fined) {
      throw new BadRequestException("This member doesn't owe a fine.");
    }
    const marked = await this.prisma.crewMember.updateMany({
      where: { id: memberId, fineTakenAt: null },
      data: { fineTakenAt: new Date(), fineTakenById: adminUserId },
    });
    if (marked.count === 0) {
      throw new ConflictException(
        "Someone already marked this fine taken. Check it wasn't taken twice.",
      );
    }
  }

  /** Takes someone out of a crew from the admin page. No Slack messages. */
  async adminRemoveMember(memberId: number): Promise<void> {
    const now = new Date();
    const member = await this.prisma.crewMember.findUnique({
      where: { id: memberId },
      include: { crew: { select: { tier: true } } },
    });
    if (!member) throw new NotFoundException('Crew member not found');
    const tier = this.requireTier(member.crew.tier);
    await this.prisma.$transaction(async (tx) => {
      await lockCrew(tx, member.crewId);
      if (!(await takeOut(tx, memberId, 'admin', now))) return;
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
   * Hours, tickets, statuses and the flame for each crew, batched: one hours
   * query per cutoff (each tier's date once it has passed, else now), and one
   * ticket and one activity query for everyone.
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

    const allIds = [
      ...new Set(
        withTier.flatMap(({ crew }) => crew.members.map((m) => m.userId)),
      ),
    ];
    const tickets = await ticketsFor(this.prisma, allIds);

    // 30-minute days, far enough back for the flame and the week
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
      const everyone = crew.members.map((member) => {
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
        const ticketBoughtAt = tickets.get(member.userId) ?? null;
        const status = memberStatus({
          ticketInTime: ticketCounts(
            tier,
            ticketBoughtAt,
            member.discountGivenAt,
          ),
          hours: h,
          pastDeadline: past,
        });
        return {
          member,
          hours: h,
          ticketBoughtAt,
          status,
          codedToday: dayMap.has(todayYmd),
          daysCodedThisWeek,
          weekSeconds,
          days: new Set(dayMap.keys()),
          todayYmd,
          removable:
            !past &&
            !member.leftAt &&
            status !== 'has_ticket' &&
            daysCodedThisWeek === 0 &&
            now.getTime() - member.joinedAt.getTime() >=
              CREW_IDLE_DAYS * DAY_MS,
        };
      });
      const status = crewStatus({
        tier,
        formed: !!crew.formedAt,
        now,
        memberStatuses: everyone
          .filter((m) => !m.member.leftAt)
          .map((m) => m.status),
      });
      const all = everyone.map((m): MemberView => ({
        ...m,
        fined: owesFine({
          tier,
          status,
          stay: m.member,
          others: crew.members.filter((o) => o.userId !== m.member.userId),
        }),
      }));
      const active = all.filter((m) => !m.member.leftAt);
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
    const ymdFor = (m: MemberView, d: Date) =>
      localDateOf(d.getTime() / 1000, m.member.user.timezone || 'UTC');
    // In UTC it's already tomorrow during a New York evening, and the days
    // people code are local ones.
    const startYmd = active.map((m) => ymdFor(m, crew.formedAt)).sort()[0];
    const members: FlameMember[] = active.map((m) => {
      // a marked discount stands in for a ticket that's been refunded
      const doneAt = m.ticketBoughtAt ?? m.member.discountGivenAt;
      return {
        joinedYmd: ymdFor(m, m.member.joinedAt),
        days: m.days,
        ticketYmd: doneAt ? ymdFor(m, doneAt) : null,
      };
    });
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
    viewer: { userId: number; joinedAt: Date },
    names: (u: MemberRow['user']) => string | null,
    now: Date,
  ): CrewResponse {
    const { userId, joinedAt } = viewer;
    return {
      crewId: view.crew.crewId,
      name: view.crew.name,
      tier: this.tierResponse(view.tier, now),
      status: view.status,
      inviteCode: view.crew.inviteCode,
      canInvite: canInvite(view, now),
      canLeave:
        view.status !== 'made_it' &&
        canLeave({ joinedAt, size: view.active.length, now }),
      leaveBy: leaveBy(joinedAt).toISOString(),
      members: view.active.map((m) => ({
        memberId: m.member.id,
        displayName: names(m.member.user),
        avatarUrl: slackAvatarUrl(m.member.user.slackUserId),
        isYou: m.member.userId === userId,
        joinedAt: m.member.joinedAt.toISOString(),
        trackedHours: m.hours.tracked,
        shippedHours: m.hours.shipped,
        approvedHours: m.hours.approved,
        status: m.status,
        codedToday: m.codedToday,
        daysCodedThisWeek: m.daysCodedThisWeek,
        removable: m.removable && m.member.userId !== userId,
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
    return !!tier && isOngoing(tier, !!crew.formedAt, now);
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
    hasTicket: boolean,
    inCrew: boolean,
  ): string | null {
    if (!user) return 'Account not found';
    if (inCrew) return "You're already in a crew.";
    if (hasTicket) return HAS_TICKET;
    if (!user.hackatimeAccount)
      return 'Link Hackatime first, so your crew can see your hours.';
    if (!user.slackUserId)
      return 'Your account needs a linked Slack account for the crew group DM.';
    return null;
  }

  private async assertCanJoin(
    userId: number,
    tier: CrewTier,
    now: Date,
  ): Promise<void> {
    if (!isSignupOpen(tier, now)) {
      throw new BadRequestException(`Signup for ${tier.name} mode has closed.`);
    }
    const [user, hasTicket] = await Promise.all([
      this.prisma.user.findUnique({
        where: { userId },
        select: { hackatimeAccount: true, slackUserId: true },
      }),
      ticketsFor(this.prisma, [userId]).then((m) => m.has(userId)),
    ]);
    const reason = this.blockedReason(user, hasTicket, false);
    if (reason) throw new BadRequestException(reason);
  }

  /**
   * Locks a crew and its people before changing who's in it, and returns how
   * things stand now.
   *
   * Every change to a crew's members takes its locks in this order: the crew's
   * row, then the users' rows, all at once and lowest ID first. Starting a crew
   * only locks the user, and selling a ticket (BalanceService) only locks the
   * buyer, so nobody holding a user's row ever waits for a crew, and none of
   * these can deadlock. Nobody here can buy a ticket until this transaction
   * ends, so a crew can't make it between checking that and changing it.
   */
  private async lockForChange(
    tx: Prisma.TransactionClient,
    crewId: number,
    tier: CrewTier,
    now: Date,
    joiningId?: number,
  ) {
    await lockCrew(tx, crewId);
    const { formedAt, members: rows } = await tx.crew.findUniqueOrThrow({
      where: { crewId },
      select: {
        formedAt: true,
        members: {
          where: { leftAt: null },
          select: { id: true, userId: true, discountGivenAt: true },
        },
      },
    });
    const ids = rows.map((m) => m.userId);
    await lockUsers(tx, joiningId ? [...ids, joiningId] : ids);

    const tickets = await ticketsFor(tx, ids);
    const members = rows.map((m) => ({
      id: m.id,
      userId: m.userId,
      hasTicket: ticketCounts(
        tier,
        tickets.get(m.userId) ?? null,
        m.discountGivenAt,
      ),
    }));
    const status = crewStatus({
      tier,
      formed: !!formedAt,
      now,
      memberStatuses: members.map((m) =>
        m.hasTicket ? 'has_ticket' : 'in_progress',
      ),
    });
    return { formed: !!formedAt, members, madeIt: status === 'made_it' };
  }

  /** No crew and no ticket, checked in a transaction holding the user's lock. */
  private async assertFree(
    tx: Prisma.TransactionClient,
    userId: number,
    now: Date,
  ): Promise<void> {
    if ((await ticketsFor(tx, [userId])).size > 0)
      throw new BadRequestException(HAS_TICKET);
    const memberships = await tx.crewMember.findMany({
      where: { userId, leftAt: null },
      include: { crew: { select: { tier: true, formedAt: true } } },
    });
    if (memberships.some((m) => this.isOngoingRow(m.crew, now))) {
      throw new ConflictException("You're already in a crew.");
    }
  }

  // --- the Fih, on joins and departures ---------------------------------------

  /**
   * Posts in the background, so nobody's click waits for Slack. One at a time
   * per crew, in the order things happened. Failures are only logged.
   */
  private announce(crewId: number, post: () => Promise<void>): void {
    if (!this.fih.enabled) return;
    const run: Promise<void> = (
      this.announcing.get(crewId) ?? Promise.resolve()
    )
      .then(post)
      .catch((err) =>
        this.logger.warn(
          `Crew ${crewId} announcement failed: ${errMessage(err)}`,
        ),
      )
      .then(() => {
        if (this.announcing.get(crewId) === run) this.announcing.delete(crewId);
      });
    this.announcing.set(crewId, run);
  }

  /** Resolves once every announcement so far has gone out. For tests. */
  async announcementsSent(): Promise<void> {
    await Promise.all(this.announcing.values());
  }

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
  private async postWelcome(
    crewId: number,
    joinedUserId: number,
  ): Promise<void> {
    const [view] = await this.buildViews(
      await this.loadCrews([crewId]),
      new Date(),
    );
    if (!view || view.active.length < CREW_MIN_SIZE) return;
    const joined = view.active.find((m) => m.member.userId === joinedUserId);
    if (!joined) return; // they've left again already
    const isThird = view.active.length > CREW_MIN_SIZE;
    await this.postToCrew(
      view,
      welcomeText({
        crewName: view.crew.name,
        tier: view.tier,
        slackIds: view.active
          .map((m) => m.member.user.slackUserId)
          .filter(Boolean),
        joinedSlackId: isThird
          ? (joined.member.user.slackUserId ?? undefined)
          : undefined,
      }),
    );
  }

  private async postDeparture(
    crewId: number,
    leaverId: number,
    removed: boolean,
  ): Promise<void> {
    const now = new Date();
    const [view] = await this.buildViews(await this.loadCrews([crewId]), now);
    if (!view || view.active.length === 0) return;
    const leaver = view.all.find((m) => m.member.userId === leaverId);
    const names = await this.namesFor(leaver ? [leaver.member.user] : []);
    await this.postToCrew(
      view,
      departureText({
        crewName: view.crew.name,
        tier: view.tier,
        name: (leaver && names(leaver.member.user)) || 'A crewmate',
        removed,
        remaining: view.active.length,
        canInvite: canInvite(view, now),
        madeIt: view.status === 'made_it',
      }),
    );
  }
}

// --- module helpers ---------------------------------------------------------

/** Room for more, signup still open, and the crew hasn't already made it. */
function canInvite(view: CrewView, now: Date): boolean {
  return (
    isSignupOpen(view.tier, now) &&
    view.active.length < CREW_MAX_SIZE &&
    view.status !== 'made_it'
  );
}

async function lockUsers(
  tx: Prisma.TransactionClient,
  userIds: number[],
): Promise<void> {
  if (userIds.length === 0) return;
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

/** Takes someone out of their crew. False if they were already out. */
async function takeOut(
  tx: Prisma.TransactionClient,
  memberId: number,
  leftReason: 'left' | 'removed' | 'admin',
  now: Date,
): Promise<boolean> {
  const { count } = await tx.crewMember.updateMany({
    where: { id: memberId, leftAt: null },
    data: { leftAt: now, leftReason },
  });
  return count === 1;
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
  const name = (raw ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Whole characters, as Postgres counts them for VARCHAR(40): slice() on the
  // string could cut an emoji in half.
  return Array.from(name).slice(0, CREW_NAME_MAX_LENGTH).join('').trim();
}

function utcMidnight(d: Date): Date {
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === 'string' ? err : 'unknown error';
}
