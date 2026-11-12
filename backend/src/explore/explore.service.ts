import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { ExploreNameChoice } from './dto/explore-name.dto';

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
   * How each author is shown, by the choice in their profile (exploreName):
   * - display (the default): Slack display name, or first name when Slack
   *   can't tell us (no linked Slack, or no SLACK_BOT_TOKEN)
   * - real: first and last name
   * - anonymous: no name (null)
   */
  private async authorNames(
    users: {
      slackUserId: string | null;
      firstName: string | null;
      lastName: string | null;
      exploreName: ExploreNameChoice;
    }[],
  ): Promise<(u: (typeof users)[number]) => { displayName: string | null }> {
    // only look up Slack names for the people who chose them
    const ids = [
      ...new Set(
        users
          .filter((u) => u.exploreName === 'display')
          .map((u) => u.slackUserId)
          .filter((id) => !!id),
      ),
    ];
    const slackNames = ids.length
      ? await this.slack.getDisplayNames(ids)
      : new Map<string, string>();
    return (u) => {
      // 'Temporary' is the placeholder name before onboarding fills it in
      const firstName =
        u.firstName && u.firstName !== 'Temporary' ? u.firstName.trim() : null;
      if (u.exploreName === 'anonymous') return { displayName: null };
      if (u.exploreName === 'real') {
        const full = [firstName, u.lastName?.trim()].filter(Boolean).join(' ');
        return { displayName: full || null };
      }
      const slackName = u.slackUserId ? slackNames.get(u.slackUserId) : null;
      return { displayName: slackName || firstName || null };
    };
  }

  async getNameSetting(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { exploreName: true },
    });
    return { exploreName: user?.exploreName ?? 'display' };
  }

  async setNameSetting(userId: number, exploreName: ExploreNameChoice) {
    const user = await this.prisma.user.update({
      where: { userId },
      data: { exploreName },
      select: { exploreName: true },
    });
    return { exploreName: user.exploreName };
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
            lastName: true,
            exploreName: true,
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
            lastName: true,
            exploreName: true,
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
