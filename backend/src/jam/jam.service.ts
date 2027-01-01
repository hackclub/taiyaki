import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { slackAvatarUrl } from '../user/avatar';
import {
  firstNameOrNull,
  resolveDisplayName,
  slackIdsNeedingNames,
} from '../user/display-name';
import {
  CLOSING_CEREMONIES,
  JAM_START,
  SUBMISSIONS_CLOSE,
  VOTING_END,
  createdDuringJam,
  jamDevPhase,
  jamPhase,
} from './jam-dates';
import { rankEntries, type JamVoteStars } from './leaderboard';
import { sameGame } from './links';

/**
 * A project that can show in the jam: not deleted, not permanently rejected,
 * a fraud check that hasn't failed, and an owner who isn't banned. Same rule
 * as explore (a plain NOT false would also drop the nulls in SQL).
 */
const LIVE_PROJECT: Prisma.ProjectWhereInput = {
  deletedAt: null,
  permReject: false,
  OR: [{ joeFraudPassed: null }, { joeFraudPassed: true }],
  user: { banned: false },
};

/** Created during the jam (any project under JAM_DEV_PHASE, for local testing). */
const jamProject = (): Prisma.ProjectWhereInput =>
  jamDevPhase() ? {} : { createdAt: { gte: JAM_START, lt: SUBMISSIONS_CLOSE } };

/** Entries that show in the gallery and count on the leaderboard. */
export const LIVE_ENTRY: Prisma.JamEntryWhereInput = {
  withdrawnAt: null,
  project: LIVE_PROJECT,
};

/**
 * Votes that count: not from a banned or fraud-flagged account. Voters must
 * have been on a team when they voted (checked in vote()).
 */
export const COUNTED_VOTE: Prisma.JamVoteWhereInput = {
  voter: { banned: false, isFraud: false },
};

/** Jam teams are at most this many people, the entry's own user included. */
export const MAX_TEAM_SIZE = 3;

const AUTHOR_SELECT = {
  slackUserId: true,
  firstName: true,
  displayName: true,
} as const;

/** The rest of an entry's team (accepted members), oldest first. */
const TEAM_SELECT = {
  where: { accepted: true },
  orderBy: { acceptedAt: 'asc' },
  select: { userId: true, user: { select: AUTHOR_SELECT } },
} as const;

export const JAM_DATES = {
  jamStart: JAM_START,
  submissionsClose: SUBMISSIONS_CLOSE,
  votingEnd: VOTING_END,
  closingCeremonies: CLOSING_CEREMONIES,
};

type AuthorUser = {
  slackUserId: string | null;
  firstName: string | null;
  displayName: string | null;
};

/**
 * A stable shuffle per viewer: everyone sees the gallery in a different
 * order, so no entry gets the top spot for every voter, but one person's
 * order doesn't jump around between visits.
 */
function shuffleKey(entryId: number, viewerId: number): number {
  let h = (entryId * 2654435761) ^ (viewerId * 40503);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

function requireSubmissions(action: string) {
  const phase = jamPhase();
  if (phase === 'before') {
    throw new BadRequestException("The jam hasn't started yet");
  }
  if (phase !== 'submissions') {
    throw new BadRequestException(`${action} only while submissions are open`);
  }
}

@Injectable()
export class JamService {
  constructor(
    private prisma: PrismaService,
    private slack: SlackService,
  ) {}

  /** Display name and Slack picture, like explore (user/display-name.ts). */
  async authors(users: AuthorUser[]) {
    const slackNames = await this.slack.getDisplayNames(
      slackIdsNeedingNames(users),
    );
    return (u: AuthorUser) => ({
      displayName: resolveDisplayName(
        u,
        slackNames,
        firstNameOrNull(u.firstName),
      ),
      avatarUrl: slackAvatarUrl(u.slackUserId),
    });
  }

  /** The live entry you're on, as its first member or an accepted teammate. */
  private async teamEntryOf(userId: number) {
    return this.prisma.jamEntry.findFirst({
      where: {
        ...LIVE_ENTRY,
        OR: [{ userId }, { members: { some: { userId, accepted: true } } }],
      },
      select: { entryId: true },
    });
  }

  /**
   * One game per person: before entering a game or asking to join a team,
   * you can't already have a game in the jam (entered, or on a team) or a
   * request waiting with another team.
   */
  private async requireNoOtherGame(userId: number) {
    if (await this.teamEntryOf(userId)) {
      throw new BadRequestException(
        "You've already got a game in the jam, and it's one game per person. Withdraw it or leave your team first",
      );
    }
    const waiting = await this.prisma.jamTeamMember.findFirst({
      where: { userId, accepted: false },
      select: { memberId: true },
    });
    if (waiting) {
      throw new BadRequestException(
        "You've asked to join a team, and it's one game per person. Cancel that request first",
      );
    }
  }

  /** A live entry's whole team: its own user, then accepted members. */
  private async teamOf(entryId: number) {
    const entry = await this.prisma.jamEntry.findFirst({
      where: { entryId, ...LIVE_ENTRY },
      select: {
        entryId: true,
        userId: true,
        project: { select: { repoUrl: true, playableUrl: true } },
        members: { where: { accepted: true }, select: { userId: true } },
      },
    });
    if (!entry) throw new NotFoundException('Entry not found');
    return {
      ...entry,
      userIds: [entry.userId, ...entry.members.map((m) => m.userId)],
    };
  }

  /** One of your projects that can go in the jam: live, made during it, shipped. */
  private async jamReadyProject(userId: number, projectId: number) {
    const project = await this.prisma.project.findFirst({
      where: { projectId, userId, ...LIVE_PROJECT },
      select: {
        projectId: true,
        createdAt: true,
        repoUrl: true,
        playableUrl: true,
        _count: { select: { submissions: true } },
        jamEntry: { select: { withdrawnAt: true } },
        jamTeamMember: { select: { entryId: true, accepted: true } },
      },
    });
    if (!project) throw new NotFoundException('Project not found');
    if (!createdDuringJam(project.createdAt)) {
      throw new BadRequestException(
        'Only projects made during the jam can be entered',
      );
    }
    if (project._count.submissions === 0) {
      throw new BadRequestException('Ship your project first, then enter it');
    }
    return project;
  }

  /**
   * The jam's phase and dates; your own jam projects and where each stands
   * (entered, on a team, or asked to join one); and the team you're on,
   * with any requests to join it.
   */
  async status(userId: number) {
    const phase = jamPhase();
    const projects = await this.prisma.project.findMany({
      where: { userId, ...jamProject(), ...LIVE_PROJECT },
      orderBy: { createdAt: 'desc' },
      select: {
        projectId: true,
        projectTitle: true,
        screenshotUrl: true,
        _count: { select: { submissions: true } },
        jamEntry: { select: { entryId: true, withdrawnAt: true } },
        jamTeamMember: {
          select: {
            memberId: true,
            entryId: true,
            accepted: true,
            entry: {
              select: {
                withdrawnAt: true,
                project: { select: { projectTitle: true } },
              },
            },
          },
        },
      },
    });
    const items = projects.map((p) => {
      const m = p.jamTeamMember;
      const membership =
        m && !m.entry.withdrawnAt
          ? {
              memberId: m.memberId,
              entryId: m.entryId,
              accepted: m.accepted,
              teamGameTitle: m.entry.project.projectTitle,
            }
          : null;
      const ownEntry =
        p.jamEntry && !p.jamEntry.withdrawnAt ? p.jamEntry.entryId : null;
      return {
        projectId: p.projectId,
        projectTitle: p.projectTitle,
        screenshotUrl: p.screenshotUrl,
        shipped: p._count.submissions > 0,
        // the entry this project counts under: its own, or the team it joined
        entryId: ownEntry ?? (membership?.accepted ? membership.entryId : null),
        membership,
      };
    });

    const teamEntry = await this.teamEntryOf(userId);
    const team = teamEntry
      ? await this.teamDetails(teamEntry.entryId, userId)
      : null;
    const participant = !!teamEntry;
    return {
      phase,
      dates: JAM_DATES,
      projects: items,
      team,
      participant,
      canVote: phase === 'voting' && participant,
    };
  }

  /** Who's on a team and who's asked to join it, for the team's own members. */
  private async teamDetails(entryId: number, viewerId: number) {
    const entry = await this.prisma.jamEntry.findUniqueOrThrow({
      where: { entryId },
      select: {
        entryId: true,
        userId: true,
        user: { select: AUTHOR_SELECT },
        project: { select: { projectTitle: true } },
        members: {
          orderBy: { createdAt: 'asc' },
          select: {
            memberId: true,
            userId: true,
            accepted: true,
            user: { select: AUTHOR_SELECT },
            project: { select: { projectTitle: true } },
          },
        },
      },
    });
    const author = await this.authors([
      entry.user,
      ...entry.members.map((m) => m.user),
    ]);
    const size = 1 + entry.members.filter((m) => m.accepted).length;
    return {
      entryId: entry.entryId,
      projectTitle: entry.project.projectTitle,
      maxSize: MAX_TEAM_SIZE,
      full: size >= MAX_TEAM_SIZE,
      members: [
        {
          memberId: null,
          ...author(entry.user),
          projectTitle: entry.project.projectTitle,
          accepted: true,
          you: entry.userId === viewerId,
        },
        ...entry.members.map((m) => ({
          memberId: m.memberId,
          ...author(m.user),
          projectTitle: m.project.projectTitle,
          accepted: m.accepted,
          you: m.userId === viewerId,
        })),
      ],
    };
  }

  /**
   * Enters one of your shipped jam projects, while submissions are open. If
   * another entry already has the same repo and playable link, it's the same
   * game: this answers 409 with that entry (teamMatch), so the app can ask
   * whether you're on that team and send a join request instead. The same
   * game never goes in the gallery twice.
   */
  async enter(userId: number, projectId: number) {
    requireSubmissions('Games can be entered');
    const project = await this.jamReadyProject(userId, projectId);
    if (project.jamTeamMember) {
      throw new BadRequestException(
        project.jamTeamMember.accepted
          ? "This game is already in the jam on a team you're on"
          : "You've asked to join a team with this game. Cancel that first to enter it on its own",
      );
    }
    await this.requireNoOtherGame(userId);

    const others = await this.prisma.jamEntry.findMany({
      where: { ...LIVE_ENTRY, projectId: { not: projectId } },
      select: {
        entryId: true,
        userId: true,
        user: { select: AUTHOR_SELECT },
        project: {
          select: { projectTitle: true, repoUrl: true, playableUrl: true },
        },
        members: TEAM_SELECT,
      },
    });
    const match = others.find((e) => sameGame(project, e.project));
    if (match) {
      const users = [match.user, ...match.members.map((m) => m.user)];
      const author = await this.authors(users);
      throw new ConflictException({
        statusCode: 409,
        message:
          'A game with the same repo and playable link is already in the jam',
        teamMatch: {
          entryId: match.entryId,
          projectTitle: match.project.projectTitle,
          makers: users.map((u) => author(u).displayName ?? 'a taiyaki bean'),
          full: users.length >= MAX_TEAM_SIZE,
          yours: match.userId === userId,
        },
      });
    }

    return this.prisma.jamEntry.upsert({
      where: { projectId },
      create: { projectId, userId },
      update: { withdrawnAt: null },
      select: { entryId: true, projectId: true },
    });
  }

  /**
   * Takes your entry out of the jam, while submissions are open. On a team,
   * the game stays in: the teammate who joined first takes it over (their
   * copy of the game becomes the entry's project) and you leave the team.
   */
  async withdraw(userId: number, entryId: number) {
    requireSubmissions('Entries can be withdrawn');
    const entry = await this.prisma.jamEntry.findFirst({
      where: { entryId, withdrawnAt: null },
      select: {
        userId: true,
        projectId: true,
        members: {
          where: { accepted: true },
          orderBy: { acceptedAt: 'asc' },
          select: { memberId: true, userId: true, projectId: true },
        },
      },
    });
    if (!entry) throw new NotFoundException('Entry not found');
    if (entry.userId !== userId) {
      throw new ForbiddenException(
        "You can only withdraw your own entry. To leave a team, use 'leave team'",
      );
    }
    const [heir] = entry.members;
    if (heir) {
      await this.prisma.$transaction([
        this.prisma.jamTeamMember.delete({
          where: { memberId: heir.memberId },
        }),
        this.prisma.jamEntry.update({
          where: { entryId },
          data: { userId: heir.userId, projectId: heir.projectId },
        }),
      ]);
      return { entryId, projectId: entry.projectId };
    }
    await this.prisma.$transaction([
      // nobody left to accept them
      this.prisma.jamTeamMember.deleteMany({ where: { entryId } }),
      this.prisma.jamEntry.update({
        where: { entryId },
        data: { withdrawnAt: new Date() },
      }),
    ]);
    return { entryId, projectId: entry.projectId };
  }

  /**
   * Asks to join a team: your copy of the game (same repo and playable link
   * as the entry's) goes in as a pending member until someone on the team
   * accepts.
   */
  async requestToJoin(userId: number, entryId: number, projectId: number) {
    requireSubmissions('Teams can be joined');
    const project = await this.jamReadyProject(userId, projectId);
    if (project.jamEntry && !project.jamEntry.withdrawnAt) {
      throw new BadRequestException(
        'This game is entered on its own. Withdraw it first to join a team',
      );
    }
    if (project.jamTeamMember) {
      throw new BadRequestException(
        project.jamTeamMember.entryId === entryId
          ? "You've already asked to join this team"
          : "You've already asked to join another team with this game",
      );
    }
    const team = await this.teamOf(entryId);
    if (team.userIds.includes(userId)) {
      throw new BadRequestException("You're already on this team");
    }
    if (!sameGame(project, team.project)) {
      throw new BadRequestException(
        "Your game's repo and playable link have to match the team's",
      );
    }
    if (team.userIds.length >= MAX_TEAM_SIZE) {
      throw new BadRequestException(
        `This team is full (${MAX_TEAM_SIZE} people)`,
      );
    }
    await this.requireNoOtherGame(userId);
    const member = await this.prisma.jamTeamMember.create({
      data: { entryId, userId, projectId },
      select: { memberId: true, entryId: true, accepted: true },
    });
    return member;
  }

  /** Lets a requested teammate in. Anyone already on the team can accept. */
  async acceptMember(userId: number, memberId: number) {
    requireSubmissions('Teammates can be accepted');
    const member = await this.prisma.jamTeamMember.findUnique({
      where: { memberId },
      select: { entryId: true, userId: true, accepted: true },
    });
    if (!member) throw new NotFoundException('Request not found');
    const team = await this.teamOf(member.entryId);
    if (!team.userIds.includes(userId)) {
      throw new ForbiddenException('Only people on the team can accept');
    }
    if (member.accepted) return { memberId, accepted: true };
    if (team.userIds.length >= MAX_TEAM_SIZE) {
      throw new BadRequestException(
        `This team is full (${MAX_TEAM_SIZE} people)`,
      );
    }
    if (await this.teamEntryOf(member.userId)) {
      throw new BadRequestException(
        "They're already on another team in the jam",
      );
    }
    // A team that this fills up declines everyone else still asking to join,
    // in the same step, so nobody waits on a request that can't be accepted.
    const nowFull = team.userIds.length + 1 >= MAX_TEAM_SIZE;
    await this.prisma.$transaction([
      this.prisma.jamTeamMember.update({
        where: { memberId },
        data: { accepted: true, acceptedAt: new Date() },
      }),
      ...(nowFull
        ? [
            this.prisma.jamTeamMember.deleteMany({
              where: {
                entryId: member.entryId,
                accepted: false,
                memberId: { not: memberId },
              },
            }),
          ]
        : []),
    ]);
    return { memberId, accepted: true };
  }

  /**
   * Removes someone from a team's member list: yourself (leaving, or
   * cancelling your request), or someone else's request that nobody has
   * accepted yet (declining it). Teammates who were accepted can only leave
   * on their own.
   */
  async removeMember(userId: number, memberId: number) {
    requireSubmissions('Teams can be changed');
    const member = await this.prisma.jamTeamMember.findUnique({
      where: { memberId },
      select: { entryId: true, userId: true, accepted: true },
    });
    if (!member) throw new NotFoundException('Request not found');
    if (member.userId !== userId) {
      if (member.accepted) {
        throw new ForbiddenException('Teammates can only leave on their own');
      }
      const team = await this.teamOf(member.entryId);
      if (!team.userIds.includes(userId)) {
        throw new ForbiddenException('Only people on the team can decline');
      }
    }
    await this.prisma.jamTeamMember.delete({ where: { memberId } });
    return { memberId, removed: true };
  }

  /**
   * Every live entry, in a per-viewer shuffled order, with public project
   * fields only (docs/data-scoping.md), the whole team as its makers, and
   * the viewer's own vote. Never any totals, so voters can't pile onto a
   * leader.
   */
  async gallery(userId: number) {
    const rows = await this.prisma.jamEntry.findMany({
      where: LIVE_ENTRY,
      select: {
        entryId: true,
        userId: true,
        project: {
          select: {
            projectId: true,
            projectTitle: true,
            projectType: true,
            description: true,
            screenshotUrl: true,
            playableUrl: true,
            repoUrl: true,
          },
        },
        user: { select: AUTHOR_SELECT },
        members: TEAM_SELECT,
        votes: {
          where: { voterId: userId },
          select: { fun: true, art: true, theme: true },
        },
      },
    });
    const author = await this.authors(
      rows.flatMap((r) => [r.user, ...r.members.map((m) => m.user)]),
    );
    rows.sort(
      (a, b) => shuffleKey(a.entryId, userId) - shuffleKey(b.entryId, userId),
    );
    return rows.map((r) => ({
      entryId: r.entryId,
      project: r.project,
      authors: [r.user, ...r.members.map((m) => m.user)].map(author),
      mine: r.userId === userId || r.members.some((m) => m.userId === userId),
      myVote: r.votes[0] ?? null,
    }));
  }

  /** Rates an entry (or changes your rating) while voting is open. */
  async vote(userId: number, entryId: number, stars: JamVoteStars) {
    const phase = jamPhase();
    if (phase === 'before' || phase === 'submissions') {
      throw new BadRequestException('Voting opens when submissions close');
    }
    if (phase === 'closed') {
      throw new BadRequestException('Voting has ended');
    }
    const team = await this.teamOf(entryId);
    if (team.userIds.includes(userId)) {
      throw new ForbiddenException("You can't rate your own team's game");
    }
    if (!(await this.teamEntryOf(userId))) {
      throw new ForbiddenException(
        'Only people who entered a game in the jam can vote',
      );
    }
    const { fun, art, theme } = stars;
    const vote = await this.prisma.jamVote.upsert({
      where: { entryId_voterId: { entryId, voterId: userId } },
      create: { entryId, voterId: userId, fun, art, theme },
      update: { fun, art, theme },
      select: { fun: true, art: true, theme: true },
    });
    return { entryId, myVote: vote };
  }

  /** Takes your vote back while voting is open. */
  async unvote(userId: number, entryId: number) {
    if (jamPhase() !== 'voting') {
      throw new BadRequestException('Voting is not open');
    }
    await this.prisma.jamVote.deleteMany({
      where: { entryId, voterId: userId },
    });
    return { entryId, myVote: null };
  }

  /**
   * Every live entry with its counted votes, ranked by Bayesian average
   * (leaderboard.ts). Admin only: it has real names and the totals. A team's
   * game is one row with every member's name.
   */
  async leaderboard() {
    const entries = await this.prisma.jamEntry.findMany({
      where: LIVE_ENTRY,
      orderBy: { entryId: 'asc' },
      select: {
        entryId: true,
        createdAt: true,
        userId: true,
        project: {
          select: {
            projectId: true,
            projectTitle: true,
            screenshotUrl: true,
            playableUrl: true,
            repoUrl: true,
          },
        },
        user: {
          select: { ...AUTHOR_SELECT, lastName: true },
        },
        members: {
          where: { accepted: true },
          orderBy: { acceptedAt: 'asc' },
          select: {
            userId: true,
            user: { select: { ...AUTHOR_SELECT, lastName: true } },
          },
        },
        votes: {
          where: COUNTED_VOTE,
          select: { voterId: true, fun: true, art: true, theme: true },
        },
      },
    });
    const { results, priorWeight, globalMean } = rankEntries(
      entries.map((e) => ({ entry: e, votes: e.votes })),
    );
    const author = await this.authors(
      entries.flatMap((e) => [e.user, ...e.members.map((m) => m.user)]),
    );
    const voters = new Set(
      entries.flatMap((e) => e.votes.map((v) => v.voterId)),
    );

    return {
      priorWeight,
      globalMean,
      totalVotes: entries.reduce((n, e) => n + e.votes.length, 0),
      voters: voters.size,
      rows: results.map(({ entry: e, ...r }) => {
        const team = [e.user, ...e.members.map((m) => m.user)];
        return {
          rank: r.rank,
          entryId: e.entryId,
          projectId: e.project.projectId,
          projectTitle: e.project.projectTitle,
          screenshotUrl: e.project.screenshotUrl,
          playableUrl: e.project.playableUrl,
          repoUrl: e.project.repoUrl,
          userId: e.userId,
          teamUserIds: [e.userId, ...e.members.map((m) => m.userId)],
          displayName: team
            .map((u) => author(u).displayName ?? 'a taiyaki bean')
            .join(', '),
          fullName: team
            .map((u) => `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim())
            .join(', '),
          slackUserId: e.user.slackUserId,
          votes: r.votes,
          overall: r.overall,
          fun: r.fun,
          art: r.art,
          theme: r.theme,
          enteredAt: e.createdAt,
        };
      }),
    };
  }
}
