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
    // Opt-in: only people who pressed "lock in" (and answered their check-ins)
    // are counted, not everyone in the huddle.
    const plan = huddle
      ? await this.lockIns.poll(channelId, huddle, now)
      : { counted: new Set<string>(), pausedAt: new Map<string, Date>() };
    const present = plan.counted;

    const open = await this.prisma.huddleSession.findMany({
      where: { channelId, leftAt: null },
    });

    const staleBefore = now.getTime() - STALE_MS;
    const stale = open.filter((s) => s.lastSeenAt.getTime() < staleBefore);
    const live = open.filter((s) => s.lastSeenAt.getTime() >= staleBefore);
    const stillHere = live.filter((s) => present.has(s.slackUserId));
    // Paused for not answering a check-in: their time stops at the check.
    const paused = live.filter((s) => plan.pausedAt.has(s.slackUserId));
    const gone = live.filter(
      (s) => !present.has(s.slackUserId) && !plan.pausedAt.has(s.slackUserId),
    );

    const tracked = new Set(stillHere.map((s) => s.slackUserId));
    const joined = [...present].filter((id) => !tracked.has(id));

    await this.prisma.$transaction([
      // A gap in polling: end the session where it was last seen.
      ...stale.map((s) =>
        this.prisma.huddleSession.update({
          where: { id: s.id },
          data: { leftAt: s.lastSeenAt },
        }),
      ),
      this.prisma.huddleSession.updateMany({
        where: { id: { in: stillHere.map((s) => s.id) } },
        data: { lastSeenAt: now },
      }),
      this.prisma.huddleSession.updateMany({
        where: { id: { in: gone.map((s) => s.id) } },
        data: { leftAt: now },
      }),
      ...paused.map((s) => {
        const at = plan.pausedAt.get(s.slackUserId);
        return this.prisma.huddleSession.update({
          where: { id: s.id },
          data: {
            leftAt:
              at < s.joinedAt
                ? s.joinedAt
                : at < s.lastSeenAt
                  ? at
                  : s.lastSeenAt,
          },
        });
      }),
      this.prisma.huddleSession.createMany({
        data: joined.map((slackUserId) => ({
          slackUserId,
          channelId,
          callId: huddle?.callId ?? null,
          joinedAt: now,
          lastSeenAt: now,
        })),
      }),
    ]);
  }
}
