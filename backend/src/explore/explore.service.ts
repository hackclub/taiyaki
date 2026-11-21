import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { slackAvatarUrl } from '../user/avatar';
import {
  firstNameOrNull,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';

export const EXPLORE_PAGE_SIZE = 20;

/**
 * Projects explore can show anything from: not deleted, a fraud check that
 * hasn't failed, and an author who isn't banned. The devlog feed uses this as
 * is, so every devlog shows, shipped or not.
 */
const LIVE_PROJECT: Prisma.ProjectWhereInput = {
  deletedAt: null,
  // joeFraudPassed is null (not reviewed yet) or true; a plain NOT false
  // would also drop the nulls in SQL
  OR: [{ joeFraudPassed: null }, { joeFraudPassed: true }],
  user: { banned: false },
};

/**
 * The projects tab only lists projects that have shipped: at least one
 * submission approved by review. That's stricter than the public project page
 * and devlog timeline (ProjectsService.getPublicProject,
 * DevlogsService.listPublic), which open up at the first submission.
 */
const SHIPPED_PROJECT: Prisma.ProjectWhereInput = {
  ...LIVE_PROJECT,
  submissions: { some: { approvalStatus: 'approved' } },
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
   * (no linked Slack, or no SLACK_BOT_TOKEN). See user/display-name.ts. Their
   * picture is their Slack one, via Cachet (user/avatar.ts).
   */
  private async authors(
    users: {
      slackUserId: string | null;
      firstName: string | null;
      displayName: string | null;
    }[],
  ): Promise<
    (u: (typeof users)[number]) => {
      displayName: string | null;
      avatarUrl: string | null;
    }
  > {
    const slackNames = await this.slack.getDisplayNames(
      slackIdsNeedingNames(users),
    );
    return (u) => ({
      displayName: resolveDisplayName(
        u,
        slackNames,
        firstNameOrNull(u.firstName),
      ),
      avatarUrl: slackAvatarUrl(u.slackUserId),
    });
  }

  /**
   * Newest devlogs across every live project, including ones that haven't
   * been submitted yet. Drafts have no public page, so `project.hasPage` says
   * whether the feed can link to it.
   */
  async devlogs(cursor?: number) {
    const rows = await this.prisma.devlog.findMany({
      where: { deletedAt: null, project: LIVE_PROJECT },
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
          select: {
            projectId: true,
            projectTitle: true,
            screenshotUrl: true,
            _count: { select: { submissions: true } },
          },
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
    const author = await this.authors(page.map((r) => r.user));

    return {
      // Tracked hours are left out on purpose: they're never public
      // (docs/data-scoping.md).
      items: page.map(
        ({
          mediaUrl,
          user,
          imageUrls,
          project: { _count, ...project },
          ...devlog
        }) => ({
          ...devlog,
          // older devlogs kept their one screenshot in mediaUrl
          imageUrls:
            imageUrls.length > 0 ? imageUrls : mediaUrl ? [mediaUrl] : [],
          // the public page opens at the first submission (fraud-failed
          // projects are already filtered out above)
          project: { ...project, hasPage: _count.submissions > 0 },
          author: author(user),
        }),
      ),
      nextCursor:
        rows.length > EXPLORE_PAGE_SIZE ? page[page.length - 1].devlogId : null,
    };
  }

  /** Shipped projects, newest first. */
  async projects(cursor?: number) {
    const rows = await this.prisma.project.findMany({
      where: SHIPPED_PROJECT,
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
    const author = await this.authors(page.map((r) => r.user));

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
