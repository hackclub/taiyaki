import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { HuddleRoomService } from './huddle-room.service';
import { HuddleLockInService } from './huddle-lock-in.service';
import { STALE_MS, huddleChannel } from './huddle-time';

/**
 * Polls the tracked huddle channel once a minute and keeps HuddleSession rows
 * in step with who is in the huddle: a new face opens a session, someone still
 * there gets lastSeenAt bumped, and someone gone has their session closed.
 * Each session is flagged lockedIn or not; locking in or pausing closes the
 * current session and opens one with the new flag.
 */
@Injectable()
export class HuddleTrackerService {
  private readonly logger = new Logger(HuddleTrackerService.name);
  private running = false;
  private failing = false;

  constructor(
    private prisma: PrismaService,
    private rooms: HuddleRoomService,
    private lockIns: HuddleLockInService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async poll(): Promise<void> {
    const channelId = huddleChannel();
    if (!channelId || !process.env.SLACK_BOT_TOKEN || this.running) return;

    this.running = true;
    try {
      await this.track(channelId, new Date());
      if (this.failing) {
        this.logger.log('Huddle tracking recovered');
        this.failing = false;
      }
    } catch (err) {
      // Log once per outage, not every minute. Open sessions stay capped at
      // their lastSeenAt and are closed as stale once polling works again.
      if (!this.failing) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(`Huddle poll failed: ${message}`);
        this.failing = true;
      }
    } finally {
      this.running = false;
    }
  }

  async track(channelId: string, now: Date): Promise<void> {
    // Fetch first: if Slack can't be reached nothing below runs.
    const huddle = await this.rooms.fetch(channelId);
    // Everyone in the huddle gets a session, for their total huddle time.
    // Sessions are flagged lockedIn only for people who pressed "lock in"
    // (and answered their check-ins); only those count on leaderboards.
    const plan = huddle
      ? await this.lockIns.poll(channelId, huddle, now)
      : { counted: new Set<string>(), pausedAt: new Map<string, Date>() };
    const members = new Set(huddle?.members ?? []);

    const open = await this.prisma.huddleSession.findMany({
      where: { channelId, leftAt: null },
      orderBy: { joinedAt: 'asc' },
    });

    const staleBefore = now.getTime() - STALE_MS;
    const stale = open.filter((s) => s.lastSeenAt.getTime() < staleBefore);
    const live = open.filter((s) => s.lastSeenAt.getTime() >= staleBefore);

    // A session whose lockedIn no longer matches is closed and a new one
    // opened with the new flag, so locked-in and plain time never overlap.
    const keepIds: number[] = [];
    const closeNow: number[] = [];
    const closeAt: Array<{ id: number; at: Date }> = [];
    const opens: Array<{ slackUserId: string; lockedIn: boolean; at: Date }> =
      [];
    const covered = new Set<string>();

    for (const s of live) {
      const id = s.slackUserId;
      const pausedAt = plan.pausedAt.get(id);
      if (!members.has(id) || covered.has(id)) {
        closeNow.push(s.id);
      } else if (pausedAt && s.lockedIn) {
        // Didn't answer a check-in: locked-in time stops at the check, and
        // they carry on as plain huddle time from there.
        const at =
          pausedAt < s.joinedAt
            ? s.joinedAt
            : pausedAt < s.lastSeenAt
              ? pausedAt
              : s.lastSeenAt;
        closeAt.push({ id: s.id, at });
        opens.push({ slackUserId: id, lockedIn: false, at });
        covered.add(id);
      } else if (s.lockedIn === plan.counted.has(id)) {
        keepIds.push(s.id);
        covered.add(id);
      } else {
        closeNow.push(s.id);
      }
    }
    for (const id of members) {
      if (!covered.has(id)) {
        opens.push({
          slackUserId: id,
          lockedIn: plan.counted.has(id),
          at: now,
        });
      }
    }

    await this.prisma.$transaction([
      // A gap in polling: end the session where it was last seen.
      ...stale.map((s) =>
        this.prisma.huddleSession.update({
          where: { id: s.id },
          data: { leftAt: s.lastSeenAt },
        }),
      ),
      this.prisma.huddleSession.updateMany({
        where: { id: { in: keepIds } },
        data: { lastSeenAt: now },
      }),
      this.prisma.huddleSession.updateMany({
        where: { id: { in: closeNow } },
        data: { leftAt: now },
      }),
      ...closeAt.map(({ id, at }) =>
        this.prisma.huddleSession.update({
          where: { id },
          data: { leftAt: at },
        }),
      ),
      this.prisma.huddleSession.createMany({
        data: opens.map(({ slackUserId, lockedIn, at }) => ({
          slackUserId,
          channelId,
          callId: huddle?.callId ?? null,
          lockedIn,
          joinedAt: at,
          lastSeenAt: now,
        })),
      }),
    ]);
  }
}
