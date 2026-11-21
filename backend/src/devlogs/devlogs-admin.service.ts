import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma.service';
import { easternParts } from '../huddles/huddle-time';
import { slackAvatarUrl } from '../user/avatar';
import {
  AdminDevlogItem,
  AdminDevlogListResponse,
  AdminDevlogStatsResponse,
} from './dto/admin-devlog-response.dto';

const DAY_MS = 24 * 3_600_000;
const TOP_LIMIT = 10;

export const DEVLOG_MEDIA_FILTERS = ['any', 'images', 'video', 'none'] as const;
export const DEVLOG_STATUS_FILTERS = ['live', 'deleted', 'all'] as const;
export const DEVLOG_SORTS = ['newest', 'oldest'] as const;

export type DevlogMediaFilter = (typeof DEVLOG_MEDIA_FILTERS)[number];
export type DevlogStatusFilter = (typeof DEVLOG_STATUS_FILTERS)[number];
export type DevlogSort = (typeof DEVLOG_SORTS)[number];

export interface AdminDevlogListParams {
  page: number;
  limit: number;
  q?: string;
  userId?: number;
  projectId?: number;
  media: DevlogMediaFilter;
  status: DevlogStatusFilter;
  sort: DevlogSort;
}

/**
 * Live: neither the devlog nor its project is deleted. Fraud-failed projects
 * and banned authors still count here; the list flags them instead.
 */
const LIVE: Prisma.DevlogWhereInput = {
  deletedAt: null,
  project: { deletedAt: null },
};

const DELETED: Prisma.DevlogWhereInput = {
  OR: [{ deletedAt: { not: null } }, { project: { deletedAt: { not: null } } }],
};

// Older devlogs kept their one screenshot in mediaUrl; it counts as an image.
const HAS_IMAGES: Prisma.DevlogWhereInput = {
  OR: [{ imageUrls: { isEmpty: false } }, { mediaUrl: { not: null } }],
};

const ORDER_NEWEST: Prisma.DevlogOrderByWithRelationInput[] = [
  { createdAt: 'desc' },
  { devlogId: 'desc' },
];
const ORDER_OLDEST: Prisma.DevlogOrderByWithRelationInput[] = [
  { createdAt: 'asc' },
  { devlogId: 'asc' },
];

const MAX_INT = 2_147_483_647;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round(value: number | null, digits = 1): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** The calendar day after a YYYY-MM-DD key. */
function nextDateKey(key: string): string {
  return new Date(Date.parse(`${key}T12:00:00Z`) + DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function fullName(u: { firstName: string; lastName: string }): string {
  return `${u.firstName} ${u.lastName}`.trim();
}

/** Older devlogs kept their one screenshot in mediaUrl; show it as imageUrls. */
function images(d: { imageUrls: string[]; mediaUrl: string | null }) {
  return d.imageUrls.length > 0 ? d.imageUrls : d.mediaUrl ? [d.mediaUrl] : [];
}

@Injectable()
export class DevlogsAdminService {
  constructor(private prisma: PrismaService) {}

  async stats(days: number): Promise<AdminDevlogStatsResponse> {
    const now = Date.now();
    const since = days > 0 ? new Date(now - days * DAY_MS) : null;
    const inWindow = since ? { createdAt: { gte: since } } : {};

    const [
      rows,
      deletedDevlogs,
      words,
      liveProjects,
      withDevlog,
      submittedProjects,
      submittedWithDevlog,
    ] = await Promise.all([
      // Every live devlog, oldest first. The gaps between devlogs need each
      // project's earlier ones too, so the window is applied below.
      this.prisma.devlog.findMany({
        where: LIVE,
        orderBy: ORDER_OLDEST,
        select: {
          projectId: true,
          userId: true,
          createdAt: true,
          hackatimeHours: true,
          imageUrls: true,
          mediaUrl: true,
          videoUrl: true,
        },
      }),
      this.prisma.devlog.count({ where: { AND: [DELETED, inWindow] } }),
      this.wordStats(since),
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.project.count({
        where: { deletedAt: null, devlogs: { some: { deletedAt: null } } },
      }),
      this.prisma.project.count({
        where: { deletedAt: null, submissions: { some: {} } },
      }),
      this.prisma.project.count({
        where: {
          deletedAt: null,
          submissions: { some: {} },
          devlogs: { some: { deletedAt: null } },
        },
      }),
    ]);

    const lastOnProject = new Map<number, (typeof rows)[number]>();
    const byAuthor = new Map<number, { count: number; last: Date }>();
    const byProject = new Map<number, { count: number; last: Date }>();
    const daily = new Map<string, number>();
    const hoursBetween: number[] = [];
    const daysBetween: number[] = [];
    let total = 0;
    let withImages = 0;
    let withVideo = 0;
    let withoutMedia = 0;
    let imageCount = 0;
    let last24h = 0;

    for (const row of rows) {
      const prev = lastOnProject.get(row.projectId);
      lastOnProject.set(row.projectId, row);
      if (row.createdAt.getTime() >= now - DAY_MS) last24h++;
      if (since && row.createdAt < since) continue;

      total++;
      const imgs = images(row).length;
      imageCount += imgs;
      if (imgs > 0) withImages++;
      if (row.videoUrl) withVideo++;
      if (imgs === 0 && !row.videoUrl) withoutMedia++;

      const author = byAuthor.get(row.userId);
      byAuthor.set(row.userId, {
        count: (author?.count ?? 0) + 1,
        last: row.createdAt,
      });
      const project = byProject.get(row.projectId);
      byProject.set(row.projectId, {
        count: (project?.count ?? 0) + 1,
        last: row.createdAt,
      });

      const { dateKey } = easternParts(row.createdAt);
      daily.set(dateKey, (daily.get(dateKey) ?? 0) + 1);

      if (prev) {
        daysBetween.push(
          (row.createdAt.getTime() - prev.createdAt.getTime()) / DAY_MS,
        );
        // Hours can drop when Hackatime is recalculated; those gaps say
        // nothing about pace, so they're left out.
        if (row.hackatimeHours !== null && prev.hackatimeHours !== null) {
          const delta = row.hackatimeHours - prev.hackatimeHours;
          if (delta >= 0) hoursBetween.push(delta);
        }
      }
    }

    const topAuthorIds = [...byAuthor.entries()]
      .sort((a, b) => b[1].count - a[1].count || +b[1].last - +a[1].last)
      .slice(0, TOP_LIMIT);
    const topProjectIds = [...byProject.entries()]
      .sort((a, b) => b[1].count - a[1].count || +b[1].last - +a[1].last)
      .slice(0, TOP_LIMIT);

    const [authors, projects] = await Promise.all([
      this.prisma.user.findMany({
        where: { userId: { in: topAuthorIds.map(([id]) => id) } },
        select: {
          userId: true,
          firstName: true,
          lastName: true,
          displayName: true,
          email: true,
          slackUserId: true,
        },
      }),
      this.prisma.project.findMany({
        where: { projectId: { in: topProjectIds.map(([id]) => id) } },
        select: {
          projectId: true,
          projectTitle: true,
          user: {
            select: {
              userId: true,
              firstName: true,
              lastName: true,
              displayName: true,
            },
          },
        },
      }),
    ]);
    const authorById = new Map(authors.map((u) => [u.userId, u]));
    const projectById = new Map(projects.map((p) => [p.projectId, p]));

    return {
      days: days > 0 ? days : null,
      totalDevlogs: total,
      deletedDevlogs,
      last24h,
      authorCount: byAuthor.size,
      projectCount: byProject.size,
      avgPerProject: byProject.size ? round(total / byProject.size) : null,
      avgPerAuthor: byAuthor.size ? round(total / byAuthor.size) : null,
      withImages,
      withVideo,
      withoutMedia,
      imageCount,
      avgWords: round(words.avg, 0),
      medianWords: round(words.median, 0),
      medianHoursBetween: round(median(hoursBetween)),
      medianDaysBetween: round(median(daysBetween)),
      coverage: {
        liveProjects,
        withDevlog,
        submittedProjects,
        submittedWithDevlog,
      },
      daily: this.dailySeries(daily, since, rows, now),
      topAuthors: topAuthorIds.flatMap(([userId, s]) => {
        const u = authorById.get(userId);
        if (!u) return [];
        return [
          {
            userId,
            displayName: u.displayName,
            fullName: fullName(u),
            email: u.email,
            avatarUrl: slackAvatarUrl(u.slackUserId),
            count: s.count,
            lastPostedAt: s.last,
          },
        ];
      }),
      topProjects: topProjectIds.flatMap(([projectId, s]) => {
        const p = projectById.get(projectId);
        if (!p) return [];
        return [
          {
            projectId,
            projectTitle: p.projectTitle,
            ownerUserId: p.user.userId,
            ownerName: p.user.displayName || fullName(p.user),
            count: s.count,
            lastPostedAt: s.last,
          },
        ];
      }),
    };
  }

  /**
   * One entry per Eastern day, zeros included, from the start of the window
   * (or the first devlog, for all time) through today.
   */
  private dailySeries(
    counts: Map<string, number>,
    since: Date | null,
    rows: { createdAt: Date }[],
    now: number,
  ) {
    const first = since ?? rows[0]?.createdAt;
    if (!first) return [];
    const end = easternParts(new Date(now)).dateKey;
    const out: { date: string; count: number }[] = [];
    // A guard against a bad clock; an event is a few months at most.
    for (
      let key = easternParts(first).dateKey;
      key <= end && out.length < 1000;
      key = nextDateKey(key)
    ) {
      out.push({ date: key, count: counts.get(key) ?? 0 });
    }
    return out;
  }

  /** Average and median devlog length in words, over live devlogs in the window. */
  private async wordStats(since: Date | null) {
    const [row] = await this.prisma.$queryRaw<
      Array<{ avg: number | null; median: number | null }>
    >`
      SELECT
        AVG(w.words)::float AS avg,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY w.words)::float AS median
      FROM (
        SELECT cardinality(regexp_split_to_array(btrim(d.content), '[[:space:]]+')) AS words
        FROM devlogs d
        JOIN projects p ON p.project_id = d.project_id
        WHERE d.deleted_at IS NULL
          AND p.deleted_at IS NULL
          ${since ? Prisma.sql`AND d.created_at >= ${since}` : Prisma.empty}
      ) w
    `;
    return { avg: row?.avg ?? null, median: row?.median ?? null };
  }

  private listWhere(params: AdminDevlogListParams): Prisma.DevlogWhereInput {
    const and: Prisma.DevlogWhereInput[] = [];

    if (params.status === 'live') and.push(LIVE);
    if (params.status === 'deleted') and.push(DELETED);
    if (params.userId) and.push({ userId: params.userId });
    if (params.projectId) and.push({ projectId: params.projectId });

    if (params.media === 'images') and.push(HAS_IMAGES);
    if (params.media === 'video') and.push({ videoUrl: { not: null } });
    if (params.media === 'none') {
      and.push({ NOT: HAS_IMAGES }, { videoUrl: null });
    }

    const term = params.q?.trim();
    if (term) {
      const contains = { contains: term, mode: 'insensitive' as const };
      const or: Prisma.DevlogWhereInput[] = [
        { content: contains },
        { project: { projectTitle: contains } },
        {
          user: {
            OR: [
              { email: contains },
              { firstName: contains },
              { lastName: contains },
              { displayName: contains },
              { slackUserId: { equals: term, mode: 'insensitive' } },
            ],
          },
        },
      ];
      // A bare number also matches a devlog, project or user ID.
      if (/^\d+$/.test(term) && Number(term) <= MAX_INT) {
        const id = Number(term);
        or.push({ devlogId: id }, { projectId: id }, { userId: id });
      }
      and.push({ OR: or });
    }

    return and.length > 0 ? { AND: and } : {};
  }

  async list(params: AdminDevlogListParams): Promise<AdminDevlogListResponse> {
    const where = this.listWhere(params);
    const [total, rows] = await Promise.all([
      this.prisma.devlog.count({ where }),
      this.prisma.devlog.findMany({
        where,
        orderBy: params.sort === 'oldest' ? ORDER_OLDEST : ORDER_NEWEST,
        skip: (params.page - 1) * params.limit,
        take: params.limit,
        select: {
          devlogId: true,
          projectId: true,
          content: true,
          mediaUrl: true,
          imageUrls: true,
          videoUrl: true,
          hackatimeHours: true,
          createdAt: true,
          updatedAt: true,
          deletedAt: true,
          project: {
            select: {
              projectId: true,
              projectTitle: true,
              projectType: true,
              deletedAt: true,
              joeFraudPassed: true,
              permReject: true,
              _count: { select: { submissions: true } },
              submissions: {
                where: { approvalStatus: 'approved' },
                select: { submissionId: true },
                take: 1,
              },
            },
          },
          user: {
            select: {
              userId: true,
              firstName: true,
              lastName: true,
              displayName: true,
              email: true,
              slackUserId: true,
              banned: true,
            },
          },
        },
      }),
    ]);

    // Each project's live devlogs in order, for "#2 of 5" and the hours
    // logged since the one before.
    const projectIds = [...new Set(rows.map((r) => r.projectId))];
    const timeline = projectIds.length
      ? await this.prisma.devlog.findMany({
          where: { projectId: { in: projectIds }, deletedAt: null },
          orderBy: ORDER_OLDEST,
          select: {
            devlogId: true,
            projectId: true,
            createdAt: true,
            hackatimeHours: true,
          },
        })
      : [];
    const timelines = new Map<number, typeof timeline>();
    for (const d of timeline) {
      const list = timelines.get(d.projectId) ?? [];
      list.push(d);
      timelines.set(d.projectId, list);
    }

    const items: AdminDevlogItem[] = rows.map((row) => {
      const list = timelines.get(row.projectId) ?? [];
      const index = list.findIndex((d) => d.devlogId === row.devlogId);
      // For a deleted devlog, "previous" is the last live one before it.
      const prev =
        index > 0
          ? list[index - 1]
          : index === -1
            ? list.filter((d) => d.createdAt < row.createdAt).at(-1)
            : undefined;
      const hoursSincePrevious =
        prev && row.hackatimeHours !== null && prev.hackatimeHours !== null
          ? round(row.hackatimeHours - prev.hackatimeHours, 2)
          : null;

      const { _count, submissions, ...project } = row.project;
      return {
        devlogId: row.devlogId,
        content: row.content,
        imageUrls: images(row),
        videoUrl: row.videoUrl,
        hackatimeHours: row.hackatimeHours,
        hoursSincePrevious,
        position: index === -1 || project.deletedAt ? null : index + 1,
        projectDevlogCount: list.length,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        deletedAt: row.deletedAt,
        project: {
          ...project,
          submissionCount: _count.submissions,
          shipped: submissions.length > 0,
        },
        author: {
          ...row.user,
          avatarUrl: slackAvatarUrl(row.user.slackUserId),
        },
      };
    });

    return { items, total, page: params.page, limit: params.limit };
  }
}
