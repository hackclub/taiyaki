import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import {
  firstNameOrNull,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';

export const EXPLORE_PAGE_SIZE = 20;

/**
 * Explore only shows projects that have shipped: at least one submission
 * approved by review. That's stricter than the public project page and devlog
 * timeline (ProjectsService.getPublicProject, DevlogsService.listPublic),
 * which open up at the first submission. Fraud-failed, deleted and banned
 * users' projects are left out too.
 */
const VISIBLE_PROJECT: Prisma.ProjectWhereInput = {
  deletedAt: null,
  submissions: { some: { approvalStatus: 'approved' } },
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

  /**
   * Each author is shown by the display name they set in their profile, else
   * their Slack display name, else their first name when Slack can't tell us
   * (no linked Slack, or no SLACK_BOT_TOKEN). See user/display-name.ts.
   */
  private async authorNames(
    users: {
      slackUserId: string | null;
      firstName: string | null;
      displayName: string | null;
    }[],
  ): Promise<(u: (typeof users)[number]) => { displayName: string | null }> {
    const slackNames = await this.slack.getDisplayNames(
      slackIdsNeedingNames(users),
    );
    return (u) => ({
      displayName: resolveDisplayName(
        u,
        slackNames,
        firstNameOrNull(u.firstName),
      ),
    });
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
        user: {
          select: {
            slackUserId: true,
            firstName: true,
            displayName: true,
          },
        },
      },
    });

    const page = rows.slice(0, EXPLORE_PAGE_SIZE);
    const author = await this.authorNames(page.map((r) => r.user));

    return {
      // Tracked hours are left out on purpose: they're never public
      // (docs/data-scoping.md).
      items: page.map(({ mediaUrl, user, imageUrls, ...devlog }) => ({
        ...devlog,
        // older devlogs kept their one screenshot in mediaUrl
        imageUrls:
          imageUrls.length > 0 ? imageUrls : mediaUrl ? [mediaUrl] : [],
        author: author(user),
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
        user: {
          select: {
            slackUserId: true,
            firstName: true,
            displayName: true,
          },
        },
        _count: { select: { devlogs: { where: { deletedAt: null } } } },
      },
    });

    const page = rows.slice(0, EXPLORE_PAGE_SIZE);
    const author = await this.authorNames(page.map((r) => r.user));

    return {
      items: page.map(({ user, _count, ...project }) => ({
        ...project,
        devlogCount: _count.devlogs,
        author: author(user),
      })),
      nextCursor:
        rows.length > EXPLORE_PAGE_SIZE
          ? page[page.length - 1].projectId
          : null,
    };
  }
}
