import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { FaqCanvasSyncService } from './faq-canvas-sync.service';
import {
  CreateFaqItemDto,
  CreateGuideDto,
  UpdateFaqItemDto,
  UpdateGuideDto,
} from './dto/help.dto';

const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

@Injectable()
export class HelpService {
  constructor(
    private prisma: PrismaService,
    // every FAQ change is copied to the Slack canvas
    private canvas: FaqCanvasSyncService,
  ) {}

  // ---- Public ---------------------------------------------------------------

  listFaq() {
    return this.prisma.faqItem.findMany({
      where: { isActive: true },
      orderBy: ORDER,
      select: { faqItemId: true, question: true, answer: true },
    });
  }

  listGuides() {
    return this.prisma.guide.findMany({
      where: { isActive: true },
      orderBy: ORDER,
      select: { guideId: true, title: true, summary: true },
    });
  }

  async getGuide(id: number) {
    const guide = await this.prisma.guide.findFirst({
      where: { guideId: id, isActive: true },
      select: {
        guideId: true,
        title: true,
        summary: true,
        body: true,
        updatedAt: true,
      },
    });
    if (!guide) throw new NotFoundException('Guide not found');
    return guide;
  }

  // ---- Admin: FAQ -------------------------------------------------------------

  adminListFaq() {
    return this.prisma.faqItem.findMany({ orderBy: ORDER });
  }

  async createFaq(dto: CreateFaqItemDto) {
    // new questions go to the bottom, or the top with atStart
    const ends = await this.prisma.faqItem.aggregate({
      _max: { sortOrder: true },
      _min: { sortOrder: true },
    });
    const item = await this.prisma.faqItem.create({
      data: {
        question: dto.question,
        answer: dto.answer,
        isActive: dto.isActive ?? true,
        sortOrder: dto.atStart
          ? (ends._min.sortOrder ?? 1) - 1
          : (ends._max.sortOrder ?? -1) + 1,
      },
    });
    this.canvas.schedule();
    return item;
  }

  async updateFaq(id: number, dto: UpdateFaqItemDto) {
    await this.findFaq(id);
    const item = await this.prisma.faqItem.update({
      where: { faqItemId: id },
      data: {
        question: dto.question,
        answer: dto.answer,
        isActive: dto.isActive,
      },
    });
    this.canvas.schedule();
    return item;
  }

  async removeFaq(id: number) {
    await this.findFaq(id);
    await this.prisma.faqItem.delete({ where: { faqItemId: id } });
    this.canvas.schedule();
    return { success: true };
  }

  async reorderFaq(ids: number[]) {
    const existing = await this.prisma.faqItem.findMany({
      select: { faqItemId: true },
    });
    this.checkSameIds(
      ids,
      existing.map((r) => r.faqItemId),
    );
    await this.prisma.$transaction(
      ids.map((faqItemId, sortOrder) =>
        this.prisma.faqItem.update({
          where: { faqItemId },
          data: { sortOrder },
        }),
      ),
    );
    this.canvas.schedule();
    return { success: true };
  }

  // ---- Admin: guides ----------------------------------------------------------

  adminListGuides() {
    return this.prisma.guide.findMany({ orderBy: ORDER });
  }

  async adminGetGuide(id: number) {
    const guide = await this.prisma.guide.findUnique({
      where: { guideId: id },
    });
    if (!guide) throw new NotFoundException('Guide not found');
    return guide;
  }

  async createGuide(dto: CreateGuideDto) {
    const last = await this.prisma.guide.aggregate({
      _max: { sortOrder: true },
    });
    return this.prisma.guide.create({
      data: {
        title: dto.title,
        summary: dto.summary?.trim() || null,
        body: dto.body,
        isActive: dto.isActive ?? true,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });
  }

  async updateGuide(id: number, dto: UpdateGuideDto) {
    await this.adminGetGuide(id);
    return this.prisma.guide.update({
      where: { guideId: id },
      data: {
        title: dto.title,
        // an empty summary clears it
        summary:
          dto.summary === undefined ? undefined : dto.summary.trim() || null,
        body: dto.body,
        isActive: dto.isActive,
      },
    });
  }

  async removeGuide(id: number) {
    await this.adminGetGuide(id);
    await this.prisma.guide.delete({ where: { guideId: id } });
    return { success: true };
  }

  async reorderGuides(ids: number[]) {
    const existing = await this.prisma.guide.findMany({
      select: { guideId: true },
    });
    this.checkSameIds(
      ids,
      existing.map((r) => r.guideId),
    );
    await this.prisma.$transaction(
      ids.map((guideId, sortOrder) =>
        this.prisma.guide.update({ where: { guideId }, data: { sortOrder } }),
      ),
    );
    return { success: true };
  }

  // ---- Helpers ----------------------------------------------------------------

  private async findFaq(id: number) {
    const item = await this.prisma.faqItem.findUnique({
      where: { faqItemId: id },
      select: { faqItemId: true },
    });
    if (!item) throw new NotFoundException('FAQ item not found');
  }

  /** A reorder must list every row exactly once. */
  private checkSameIds(ids: number[], existing: number[]) {
    const given = new Set(ids);
    if (
      given.size !== ids.length ||
      given.size !== existing.length ||
      existing.some((id) => !given.has(id))
    ) {
      throw new BadRequestException('List every item exactly once');
    }
  }
}
