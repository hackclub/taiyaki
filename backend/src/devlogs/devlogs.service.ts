import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { CreateDevlogDto } from './dto/create-devlog.dto';

const DEVLOG_SELECT = {
  devlogId: true,
  projectId: true,
  content: true,
  mediaUrl: true,
  imageUrls: true,
  videoUrl: true,
  hackatimeHours: true,
  createdAt: true,
} as const;

type DevlogRow = Prisma.DevlogGetPayload<{ select: typeof DEVLOG_SELECT }>;

/** Older devlogs kept their one screenshot in mediaUrl; show it as imageUrls. */
function toResponse({ mediaUrl, ...devlog }: DevlogRow) {
  const imageUrls =
    devlog.imageUrls.length > 0 ? devlog.imageUrls : mediaUrl ? [mediaUrl] : [];
  return { ...devlog, imageUrls };
}

@Injectable()
export class DevlogsService {
  constructor(private prisma: PrismaService) {}

  /** Loads a live project and checks the caller owns it. */
  private async getOwnedProject(projectId: number, userId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        projectId: true,
        userId: true,
        deletedAt: true,
        permReject: true,
        nowHackatimeHours: true,
      },
    });

    if (!project || project.deletedAt) {
      throw new NotFoundException('Project not found');
    }

    if (project.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }

    return project;
  }

  async listForOwner(projectId: number, userId: number) {
    await this.getOwnedProject(projectId, userId);
    const devlogs = await this.prisma.devlog.findMany({
      where: { projectId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: DEVLOG_SELECT,
    });
    return devlogs.map(toResponse);
  }

  /**
   * Public timeline. Uses the same visibility rule as the public project page
   * (ProjectsService.getPublicProject): drafts and fraud-flagged projects 404.
   */
  async listPublic(projectId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        deletedAt: true,
        joeFraudPassed: true,
        _count: { select: { submissions: true } },
      },
    });

    if (
      !project ||
      project.deletedAt ||
      project._count.submissions === 0 ||
      project.joeFraudPassed === false
    ) {
      throw new NotFoundException('Project not found');
    }

    const devlogs = await this.prisma.devlog.findMany({
      where: { projectId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: DEVLOG_SELECT,
    });
    // Tracked hours are work/review state and never public (docs/data-scoping.md).
    return devlogs.map((d) => ({ ...toResponse(d), hackatimeHours: null }));
  }

  async create(projectId: number, userId: number, dto: CreateDevlogDto) {
    const project = await this.getOwnedProject(projectId, userId);

    // Permanently rejected projects are frozen, same as edits.
    if (project.permReject) {
      throw new ForbiddenException('This project can no longer be updated.');
    }

    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('Devlog content is required');
    }

    // Every new devlog shows what changed: at least one screenshot or a
    // clip. Devlogs posted before this rule keep showing as they are.
    const imageUrls = dto.imageUrls ?? [];
    const videoUrl = dto.videoUrl || null;
    if (imageUrls.length === 0 && !videoUrl) {
      throw new BadRequestException(
        'Add at least one screenshot or a clip to your devlog',
      );
    }

    const devlog = await this.prisma.devlog.create({
      data: {
        projectId,
        userId,
        content,
        imageUrls,
        videoUrl,
        hackatimeHours: project.nowHackatimeHours,
      },
      select: DEVLOG_SELECT,
    });
    return toResponse(devlog);
  }

  async remove(projectId: number, devlogId: number, userId: number) {
    await this.getOwnedProject(projectId, userId);

    // Scoping the soft delete to project + owner means count===0 covers both
    // "no such devlog" and "not yours" without a separate read.
    const result = await this.prisma.devlog.updateMany({
      where: { devlogId, projectId, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException('Devlog not found');
    }

    return { success: true };
  }
}
