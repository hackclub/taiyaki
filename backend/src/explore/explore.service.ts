import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { Role } from '../auth/enums/role.enum';
import { hasRole } from '../auth/roles.util';
import { REACTION_KINDS, type ReactionKind } from './devlog-social';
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

/** Comments that show: not deleted, and not by someone who's since been banned. */
const VISIBLE_COMMENT: Prisma.DevlogCommentWhereInput = {
  deletedAt: null,
  user: { banned: false },
};

/** Who can delete anyone's comment (everyone can delete their own). */
const MODERATORS = [Role.Admin, Role.Reviewer];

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
  async devlogs(userId: number, cursor?: number) {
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
        _count: {
          select: { comments: { where: VISIBLE_COMMENT } },
        },
      },
    });

    const page = rows.slice(0, EXPLORE_PAGE_SIZE);
    const [author, reactions] = await Promise.all([
      this.authors(page.map((r) => r.user)),
      this.reactionsFor(
        page.map((r) => r.devlogId),
        userId,
      ),
    ]);

    return {
      // Tracked hours are left out on purpose: they're never public
      // (docs/data-scoping.md).
      items: page.map(
        ({
          mediaUrl,
          user,
          imageUrls,
          _count: devlogCount,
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
          reactions: reactions(devlog.devlogId),
          commentCount: devlogCount.comments,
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

  // ---- Reactions and comments ----------------------------------------------

  /**
   * Reaction counts for these devlogs, with which ones `userId` added. Returns
   * a lookup giving every kind in display order, so zeros show too.
   */
  private async reactionsFor(devlogIds: number[], userId: number) {
    if (devlogIds.length === 0) return () => this.emptyReactions();
    const [counts, mine] = await Promise.all([
      this.prisma.devlogReaction.groupBy({
        by: ['devlogId', 'kind'],
        where: { devlogId: { in: devlogIds } },
        _count: { _all: true },
      }),
      this.prisma.devlogReaction.findMany({
        where: { devlogId: { in: devlogIds }, userId },
        select: { devlogId: true, kind: true },
      }),
    ]);
    const count = new Map(
      counts.map((c) => [`${c.devlogId}:${c.kind}`, c._count._all]),
    );
    const own = new Set(mine.map((m) => `${m.devlogId}:${m.kind}`));
    return (devlogId: number) =>
      REACTION_KINDS.map((kind) => ({
        kind,
        count: count.get(`${devlogId}:${kind}`) ?? 0,
        mine: own.has(`${devlogId}:${kind}`),
      }));
  }

  private emptyReactions() {
    return REACTION_KINDS.map((kind) => ({ kind, count: 0, mine: false }));
  }

  /** A devlog the explore feed shows, or 404 (deleted, or its project is hidden). */
  private async visibleDevlog(devlogId: number) {
    const devlog = await this.prisma.devlog.findFirst({
      where: { devlogId, deletedAt: null, project: LIVE_PROJECT },
      select: { devlogId: true },
    });
    if (!devlog) throw new NotFoundException('Devlog not found');
  }

  /** Adds (on) or removes (off) the user's reaction; returns the new counts. */
  async react(
    devlogId: number,
    userId: number,
    kind: ReactionKind,
    on: boolean,
  ) {
    await this.visibleDevlog(devlogId);
    if (on) {
      await this.prisma.devlogReaction.upsert({
        where: { devlogId_userId_kind: { devlogId, userId, kind } },
        create: { devlogId, userId, kind },
        update: {},
      });
    } else {
      await this.prisma.devlogReaction.deleteMany({
        where: { devlogId, userId, kind },
      });
    }
    const reactions = await this.reactionsFor([devlogId], userId);
    return { reactions: reactions(devlogId) };
  }

  /** A devlog's comments, oldest first, each with whether `viewer` can delete it. */
  async comments(
    devlogId: number,
    viewer: { userId: number; roles: string[] },
  ) {
    await this.visibleDevlog(devlogId);
    const rows = await this.prisma.devlogComment.findMany({
      where: { devlogId, ...VISIBLE_COMMENT },
      orderBy: [{ createdAt: 'asc' }, { commentId: 'asc' }],
      take: 200,
      select: {
        commentId: true,
        body: true,
        createdAt: true,
        userId: true,
        user: {
          select: { slackUserId: true, firstName: true, displayName: true },
        },
      },
    });
    const author = await this.authors(rows.map((r) => r.user));
    const moderator = hasRole(viewer.roles, ...MODERATORS);
    return rows.map(({ userId, user, ...c }) => ({
      ...c,
      author: author(user),
      canDelete: moderator || userId === viewer.userId,
    }));
  }

  async addComment(
    devlogId: number,
    viewer: { userId: number; roles: string[] },
    body: string,
  ) {
    const text = body.trim();
    if (!text) throw new BadRequestException('Comment is empty');
    await this.visibleDevlog(devlogId);
    const row = await this.prisma.devlogComment.create({
      data: { devlogId, userId: viewer.userId, body: text },
      select: {
        commentId: true,
        body: true,
        createdAt: true,
        user: {
          select: { slackUserId: true, firstName: true, displayName: true },
        },
      },
    });
    const { user, ...c } = row;
    const author = await this.authors([user]);
    return { ...c, author: author(user), canDelete: true };
  }

  /** Soft deletes a comment: the author's own, or any for admins and reviewers. */
  async deleteComment(
    commentId: number,
    viewer: { userId: number; roles: string[] },
  ) {
    const comment = await this.prisma.devlogComment.findFirst({
      where: { commentId, deletedAt: null },
      select: { userId: true },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    if (
      comment.userId !== viewer.userId &&
      !hasRole(viewer.roles, ...MODERATORS)
    ) {
      throw new ForbiddenException('You can only delete your own comments');
    }
    await this.prisma.devlogComment.update({
      where: { commentId },
      data: { deletedAt: new Date(), deletedBy: viewer.userId },
    });
    return { success: true };
  }
}
