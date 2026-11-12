import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';

export const EXPLORE_PAGE_SIZE = 20;

/**
 * Same visibility rule as the public project page and devlog timeline
 * (ProjectsService.getPublicProject, DevlogsService.listPublic): live projects
 * that have been shipped at least once and haven't failed fraud review. Banned
 * users' projects are left out too.
 */
const VISIBLE_PROJECT: Prisma.ProjectWhereInput = {
  deletedAt: null,
  submissions: { some: {} },
  // joeFraudPassed is null (not reviewed yet) or true; a plain NOT false
  // would also drop the nulls in SQL
  OR: [{ joeFraudPassed: null }, { joeFraudPassed: true }],
  user: { banned: false },
};

@Injectable()
export class ExploreService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  /** Slack display names for the given authors; nobody's real name. */
  private async displayNames(slackIds: (string | null)[]) {
    const ids = [...new Set(slackIds.filter((id): id is string => !!id))];
    return ids.length
      ? this.slack.getDisplayNames(ids)
      : new Map<string, string>();
  }

  /** Newest devlogs across every visible project. */
  async devlogs(cursor?: number) {
    const rows = await this.prisma.devlog.findMany({
      where: { deletedAt: null, project: VISIBLE_PROJECT },
      orderBy: [{ createdAt: 'desc' }, { devlogId: 'desc' }],
      take: EXPLORE_PAGE_SIZE + 1,
      ...(cursor ? { cursor: { devlogId: cursor }, skip: 1 } : {}),
      select: {
        devlogId: true,
        content: true,
        mediaUrl: true,
        imageUrls: true,
        videoUrl: true,
        createdAt: true,
        project: {
          select: { projectId: true, projectTitle: true, screenshotUrl: true },
        },
        user: { select: { slackUserId: true } },
      },
    });

    const page = rows.slice(0, EXPLORE_PAGE_SIZE);
    const names = await this.displayNames(page.map((r) => r.user.slackUserId));

    return {
      // Tracked hours are left out on purpose: they're never public
      // (docs/data-scoping.md).
      items: page.map(({ mediaUrl, user, imageUrls, ...devlog }) => ({
        ...devlog,
        // older devlogs kept their one screenshot in mediaUrl
        imageUrls:
          imageUrls.length > 0 ? imageUrls : mediaUrl ? [mediaUrl] : [],
        author: {
          displayName: user.slackUserId
            ? (names.get(user.slackUserId) ?? null)
            : null,
        },
      })),
      nextCursor:
        rows.length > EXPLORE_PAGE_SIZE ? page[page.length - 1].devlogId : null,
    };
  }

  /** Visible projects, newest first. */
  async projects(cursor?: number) {
    const rows = await this.prisma.project.findMany({
      where: VISIBLE_PROJECT,
      orderBy: [{ createdAt: 'desc' }, { projectId: 'desc' }],
      take: EXPLORE_PAGE_SIZE + 1,
      ...(cursor ? { cursor: { projectId: cursor }, skip: 1 } : {}),
      select: {
        projectId: true,
        projectTitle: true,
        projectType: true,
        description: true,
        screenshotUrl: true,
        playableUrl: true,
        repoUrl: true,
        createdAt: true,
        user: { select: { slackUserId: true } },
        _count: { select: { devlogs: { where: { deletedAt: null } } } },
      },
    });

    const page = rows.slice(0, EXPLORE_PAGE_SIZE);
    const names = await this.displayNames(page.map((r) => r.user.slackUserId));

    return {
      items: page.map(({ user, _count, ...project }) => ({
        ...project,
        devlogCount: _count.devlogs,
        author: {
          displayName: user.slackUserId
            ? (names.get(user.slackUserId) ?? null)
            : null,
        },
      })),
      nextCursor:
        rows.length > EXPLORE_PAGE_SIZE
          ? page[page.length - 1].projectId
          : null,
    };
  }
}
