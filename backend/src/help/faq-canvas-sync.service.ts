import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { canvasBody, renderFaqCanvas, sameCanvas } from './faq-canvas';

// headings at the top of the canvas; more than one means an earlier version
// wrote the title twice, which the next write cleans up
const titleLines = (markdown: string) => {
  let n = 0;
  for (const line of markdown.replace(/\r/g, '').split('\n')) {
    if (!line.trim()) continue;
    if (/^#{1,6}\s/.test(line.trim())) n++;
    else break;
  }
  return n;
};

export type FaqCanvasStatus = {
  /** null when SLACK_FAQ_CANVAS_ID isn't set, so nothing is written to Slack */
  canvasId: string | null;
  /** last time the canvas was rewritten from the website */
  lastPushedAt: Date | null;
  /** last time the canvas was checked (written, or found already up to date) */
  lastCheckedAt: Date | null;
  /** why the last write failed; the canvas was left as it was */
  lastError: string | null;
  /** a change is waiting to be written */
  pending: boolean;
};

// Edits made close together (a reorder, then a save) go out as one write.
const DEBOUNCE_MS = 3000;

/**
 * Keeps the FAQ Slack canvas in step with the website: the website FAQ is the
 * source, and the canvas is rewritten from it (in the canvas's own format,
 * keeping its title) a few seconds after any FAQ change in the admin
 * dashboard, at startup, and from the admin FAQ page's "update canvas now".
 * Only shown questions are written, in the website's order.
 *
 * Needs SLACK_FAQ_CANVAS_ID and a bot with canvases:read (to keep the title)
 * and canvases:write, which can edit the canvas.
 */
@Injectable()
export class FaqCanvasSyncService implements OnModuleInit {
  private readonly logger = new Logger(FaqCanvasSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<FaqCanvasStatus> | null = null;
  private again = false;
  private status: FaqCanvasStatus = {
    canvasId: process.env.SLACK_FAQ_CANVAS_ID?.trim() || null,
    lastPushedAt: null,
    lastCheckedAt: null,
    lastError: null,
    pending: false,
  };

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  onModuleInit() {
    // catches anything changed while the last deploy was down
    if (this.status.canvasId) this.schedule();
  }

  getStatus(): FaqCanvasStatus {
    return { ...this.status };
  }

  /** Call after any FAQ change; the canvas is rewritten shortly after. */
  schedule() {
    if (!this.status.canvasId) return;
    this.status.pending = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.push().catch((err) =>
        this.logger.error('FAQ canvas update threw:', err),
      );
    }, DEBOUNCE_MS);
  }

  /** Rewrites the canvas now. One write at a time; a change mid-write queues one more. */
  push(): Promise<FaqCanvasStatus> {
    if (!this.status.canvasId) return Promise.resolve(this.getStatus());
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.running !== null) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.schedule();
      }
    });
    return this.running;
  }

  private async run(): Promise<FaqCanvasStatus> {
    const canvasId = this.status.canvasId;
    this.status.pending = false;
    this.status.lastCheckedAt = new Date();

    const items = await this.prisma.faqItem.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { question: true, answer: true },
    });

    // Slack keeps the canvas's title, so only the questions are written. The
    // canvas is read first to skip the write when nothing changed; if it
    // can't be read, write anyway.
    const current = await this.slack.getCanvasMarkdown(canvasId);
    const existing = 'content' in current ? current.content : null;
    const markdown = renderFaqCanvas(items);

    if (
      existing !== null &&
      titleLines(existing) <= 1 &&
      sameCanvas(canvasBody(existing), markdown)
    ) {
      this.status.lastError = null;
      return this.getStatus();
    }

    const result = await this.slack.replaceCanvasMarkdown(canvasId, markdown);
    if ('error' in result) {
      this.status.lastError = explain(result.error);
      this.logger.warn(`FAQ canvas not updated: ${this.status.lastError}`);
      return this.getStatus();
    }

    this.status.lastError = null;
    this.status.lastPushedAt = new Date();
    this.logger.log(`FAQ canvas updated (${items.length} questions)`);
    return this.getStatus();
  }
}

function explain(error: string): string {
  switch (error) {
    case 'missing_scope':
      return 'missing_scope: the Slack bot needs the canvases:write scope';
    case 'canvas_not_found':
      return "canvas_not_found: the Slack bot can't see the canvas";
    case 'access_denied':
    case 'no_permission':
    case 'restricted_action':
      return `${error}: the Slack bot isn't allowed to edit the canvas (give it edit access)`;
    case 'canvas_editing_locked':
      return 'canvas_editing_locked: someone is editing the canvas; it will retry on the next change';
    default:
      return error;
  }
}
