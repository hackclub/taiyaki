import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { parseFaqCanvas } from './faq-canvas.parser';

export type FaqCanvasStatus = {
  /** null when SLACK_FAQ_CANVAS_ID isn't set, so the FAQ is edited by hand */
  canvasId: string | null;
  lastCheckedAt: Date | null;
  /** last time the canvas changed the FAQ */
  lastChangedAt: Date | null;
  /** why the last check failed; the FAQ is left as it was */
  lastError: string | null;
  questionCount: number | null;
};

/**
 * Keeps the FAQ in step with the Taiyaki FAQ Slack canvas: the canvas is the
 * source, so whatever questions it has (in its order) replace the FAQ. Only
 * the questions and answers sync; the site keeps its own look.
 *
 * Runs at startup and every 5 minutes, and from the admin FAQ page's
 * "sync now". If Slack can't be reached or the canvas has no questions, the
 * FAQ is left alone and the reason shows on the admin page.
 */
@Injectable()
export class FaqCanvasSyncService implements OnModuleInit {
  private readonly logger = new Logger(FaqCanvasSyncService.name);
  private running: Promise<FaqCanvasStatus> | null = null;
  private status: FaqCanvasStatus = {
    canvasId: process.env.SLACK_FAQ_CANVAS_ID?.trim() || null,
    lastCheckedAt: null,
    lastChangedAt: null,
    lastError: null,
    questionCount: null,
  };

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  onModuleInit() {
    if (!this.status.canvasId) return;
    this.sync().catch((err) =>
      this.logger.error('Startup FAQ canvas sync threw:', err),
    );
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async handleInterval() {
    if (this.status.canvasId) await this.sync();
  }

  getStatus(): FaqCanvasStatus {
    return { ...this.status };
  }

  /** One sync at a time; a second caller waits for the one in flight. */
  sync(): Promise<FaqCanvasStatus> {
    this.running ??= this.run().finally(() => (this.running = null));
    return this.running;
  }

  private async run(): Promise<FaqCanvasStatus> {
    const canvasId = this.status.canvasId;
    if (!canvasId) return this.getStatus();
    this.status.lastCheckedAt = new Date();

    const result = await this.slack.getCanvasMarkdown(canvasId);
    if ('error' in result) {
      return this.fail(
        result.error === 'missing_scope'
          ? 'missing_scope: the Slack bot needs the canvases:read scope'
          : result.error === 'canvas_not_found'
            ? "canvas_not_found: the Slack bot can't see the canvas (share it with the bot or a channel the bot is in)"
            : result.error,
      );
    }

    const pairs = parseFaqCanvas(result.content);
    if (pairs.length === 0) {
      return this.fail('no questions found on the canvas');
    }

    const current = await this.prisma.faqItem.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { question: true, answer: true, isActive: true },
    });
    const same =
      current.length === pairs.length &&
      current.every(
        (row, i) =>
          row.isActive &&
          row.question === pairs[i].question &&
          row.answer === pairs[i].answer,
      );

    if (!same) {
      await this.prisma.$transaction([
        this.prisma.faqItem.deleteMany({}),
        this.prisma.faqItem.createMany({
          data: pairs.map((p, sortOrder) => ({
            question: p.question.slice(0, 300),
            answer: p.answer,
            sortOrder,
            isActive: true,
          })),
        }),
      ]);
      this.status.lastChangedAt = new Date();
      this.logger.log(
        `FAQ updated from the Slack canvas (${pairs.length} questions)`,
      );
    }

    this.status.lastError = null;
    this.status.questionCount = pairs.length;
    return this.getStatus();
  }

  private fail(reason: string): FaqCanvasStatus {
    this.status.lastError = reason;
    this.logger.warn(`FAQ canvas sync skipped: ${reason}`);
    return this.getStatus();
  }
}
