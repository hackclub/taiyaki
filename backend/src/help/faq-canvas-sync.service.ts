import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import {
  FaqEntry,
  canvasTextFor,
  faqToText,
  mergeCanvasEdit,
  parseFaqCanvas,
  parseFaqText,
  renderFaqCanvas,
} from './faq-canvas';

export type FaqCanvasStatus = {
  /** null when SLACK_FAQ_CANVAS_ID isn't set, so there's nothing to sync with */
  canvasId: string | null;
  /** last time both sides were seen to match */
  lastSyncedAt: Date | null;
  /** why they don't match right now; neither side was changed */
  lastError: string | null;
  /** the canvas's text when both sides were edited and someone has to pick */
  conflictText: string | null;
};

export type FaqDoc = { text: string; canvas: FaqCanvasStatus };

export type FaqSide = 'website' | 'canvas';

const ROW = { id: 'faq' };
const POLL_MS = 20_000;
// Slack can hand back the old canvas for a moment after a write
const WRITE_SETTLE_MS = 10_000;

/**
 * Keeps the website FAQ and the FAQ Slack canvas the same, whichever one is
 * edited. What both held when they last matched is stored (FaqCanvasSync), so
 * each sync can tell which side changed since and copy that one over the
 * other. If both changed, neither is touched until someone picks one on the
 * admin FAQ page.
 *
 * Website saves are written to the canvas straight away. The canvas is read
 * every 20 seconds, and an edit is taken once it reads the same twice in a
 * row, so a half-typed answer doesn't reach the site.
 *
 * Needs SLACK_FAQ_CANVAS_ID and a bot with canvases:read and canvases:write
 * that can edit the canvas. Without it the FAQ is only edited on the website.
 */
@Injectable()
export class FaqCanvasSyncService {
  private readonly logger = new Logger(FaqCanvasSyncService.name);
  private queue: Promise<unknown> = Promise.resolve();
  private polling = false;
  private lastSeenCanvas: string | null = null;
  private wroteAt = 0;
  private status: FaqCanvasStatus = {
    canvasId: process.env.SLACK_FAQ_CANVAS_ID?.trim() || null,
    lastSyncedAt: null,
    lastError: null,
    conflictText: null,
  };

  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  @Interval(POLL_MS)
  async poll() {
    if (!this.status.canvasId || this.polling) return;
    this.polling = true;
    try {
      await this.exclusive(() => this.run({ settled: true }));
    } catch (err) {
      this.logger.error('FAQ canvas sync threw:', err);
    } finally {
      this.polling = false;
    }
  }

  async getDoc(): Promise<FaqDoc> {
    return {
      text: faqToText(await this.siteEntries()),
      canvas: { ...this.status },
    };
  }

  /**
   * Saves the text box. `baseText` is the text it was opened with: if the FAQ
   * has changed since (here or on the canvas), nothing is saved.
   */
  save(text: string, baseText: string): Promise<FaqDoc> {
    const { entries, problems } = parseFaqText(text);
    if (problems.length > 0) throw new BadRequestException(problems.join('. '));

    return this.exclusive(async () => {
      // picks up a canvas edit made moments ago, so it isn't written over
      await this.run();
      if (faqToText(await this.siteEntries()) !== baseText) {
        throw new ConflictException(
          'The FAQ was changed somewhere else since you opened it',
        );
      }
      await this.replaceSite(entries);
      await this.run();
      return this.getDoc();
    });
  }

  /** Syncs now. `keep` settles a conflict by copying that side over the other. */
  sync(keep?: FaqSide): Promise<FaqDoc> {
    return this.exclusive(async () => {
      await this.run({ keep });
      return this.getDoc();
    });
  }

  /** One sync or save at a time. */
  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    const result = this.queue.then(job);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async run({
    keep,
    settled = false,
  }: { keep?: FaqSide; settled?: boolean } = {}): Promise<void> {
    const { canvasId } = this.status;
    if (!canvasId) return;

    const read = await this.slack.getCanvasMarkdown(canvasId);
    if ('error' in read) return this.fail(explain(read.error));

    const site = await this.siteEntries();
    const shown = site.filter((e) => !e.hidden);
    const siteText = faqToText(shown);
    const canvas = parseFaqCanvas(read.content);
    const canvasText = faqToText(canvas.entries);
    const seenTwice = this.lastSeenCanvas === canvasText;
    this.lastSeenCanvas = canvasText;

    if (siteText === canvasText) return this.matched(siteText, canvasText);

    const base = await this.prisma.faqCanvasSync.findUnique({ where: ROW });
    const siteChanged = base?.siteText !== siteText;
    const canvasChanged =
      base?.canvasText !== canvasText &&
      Date.now() - this.wroteAt > WRITE_SETTLE_MS;

    if (!keep) {
      if (!siteChanged && !canvasChanged) {
        // both are as the last sync left them (or the write is still landing)
        this.clear();
        return;
      }
      if (siteChanged && canvasChanged) {
        this.status.conflictText = canvasText;
        return this.fail(
          'the website and the canvas were both changed, so neither was updated',
        );
      }
      if (canvasChanged && settled && !seenTwice) return;
    }

    if (keep ? keep === 'website' : siteChanged) {
      if (shown.length === 0)
        return this.fail('every question is hidden, so the canvas was left');
      const result = await this.slack.replaceCanvasMarkdown(
        canvasId,
        renderFaqCanvas(shown),
      );
      if ('error' in result) return this.fail(explain(result.error));
      this.wroteAt = Date.now();
      await this.matched(siteText, canvasTextFor(shown));
      this.logger.log(`FAQ canvas updated (${shown.length} questions)`);
      return;
    }

    // an emptied canvas or an unanswered question never reaches the site
    if (canvas.problems.length > 0)
      return this.fail(
        `the canvas can't be copied to the website yet: ${canvas.problems.join('. ')}`,
      );
    const merged = mergeCanvasEdit(site, canvas.entries);
    await this.replaceSite(merged);
    await this.matched(faqToText(merged.filter((e) => !e.hidden)), canvasText);
    this.logger.log(
      `FAQ updated from the canvas (${canvas.entries.length} questions)`,
    );
  }

  private async siteEntries(): Promise<FaqEntry[]> {
    const rows = await this.prisma.faqItem.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { question: true, answer: true, isActive: true },
    });
    return rows.map((r) => ({
      question: r.question,
      answer: r.answer,
      hidden: !r.isActive,
    }));
  }

  /** Makes the FAQ exactly these questions; ones with the same wording keep their row. */
  private async replaceSite(entries: FaqEntry[]) {
    await this.prisma.$transaction(async (tx) => {
      const left = await tx.faqItem.findMany({ orderBy: { sortOrder: 'asc' } });
      for (const [sortOrder, e] of entries.entries()) {
        const data = {
          question: e.question,
          answer: e.answer,
          isActive: !e.hidden,
          sortOrder,
        };
        const at = left.findIndex((r) => r.question === e.question);
        if (at === -1) {
          await tx.faqItem.create({ data });
          continue;
        }
        const [row] = left.splice(at, 1);
        if (
          row.answer !== data.answer ||
          row.isActive !== data.isActive ||
          row.sortOrder !== sortOrder
        )
          await tx.faqItem.update({
            where: { faqItemId: row.faqItemId },
            data,
          });
      }
      await tx.faqItem.deleteMany({
        where: { faqItemId: { in: left.map((r) => r.faqItemId) } },
      });
    });
  }

  private async matched(siteText: string, canvasText: string) {
    const base = await this.prisma.faqCanvasSync.findUnique({ where: ROW });
    if (base?.siteText !== siteText || base?.canvasText !== canvasText)
      await this.prisma.faqCanvasSync.upsert({
        where: ROW,
        create: { ...ROW, siteText, canvasText },
        update: { siteText, canvasText },
      });
    this.clear();
  }

  private clear() {
    this.status.lastSyncedAt = new Date();
    this.status.lastError = null;
    this.status.conflictText = null;
  }

  private fail(reason: string) {
    // it's retried every poll, so only log it when it's new
    if (this.status.lastError !== reason)
      this.logger.warn(`FAQ and canvas not synced: ${reason}`);
    this.status.lastError = reason;
  }
}

function explain(error: string): string {
  switch (error) {
    case 'missing_scope':
      return 'missing_scope: the Slack bot needs the canvases:read and canvases:write scopes';
    case 'canvas_not_found':
      return "canvas_not_found: the Slack bot can't see the canvas";
    case 'access_denied':
    case 'no_permission':
    case 'restricted_action':
      return `${error}: the Slack bot isn't allowed to edit the canvas (give it edit access)`;
    case 'canvas_editing_locked':
      return 'canvas_editing_locked: someone is editing the canvas; it will retry shortly';
    default:
      return error;
  }
}
