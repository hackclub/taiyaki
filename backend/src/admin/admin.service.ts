import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { SlackService } from '../slack/slack.service';
import { ManifestService } from '../manifest/manifest.service';
import { MetricsService } from '../metrics/metrics.service';
import { FraudReviewService } from '../fraud-review/fraud-review.service';
import { StreakService } from '../streaks/streak.service';
import { HackatimeService } from '../hackatime/hackatime.service';
import { LoopsService } from '../loops/loops.service';
import { BalanceService } from '../balance/balance.service';
import { AirtableService } from '../airtable/airtable.service';
import { AUDIT_ACTIONS } from '../submission-approval/audit-actions';
import { Prisma } from '../../generated/prisma/client';
import * as Papa from 'papaparse';
import { isOwnYsws } from '../utils/ysws';
import { Role } from '../auth/enums/role.enum';

export type AdminUserSort =
  | 'recent'
  | 'streak-desc'
  | 'streak-asc'
  | 'longest-desc';

type WhitelistField = 'submissionWhitelist' | 'shopWhitelist';

type ManifestSummary = {
  entries: {
    projectId: number;
    priorYswsHoursShipped: number;
    priorYswsNames: string[];
  }[];
  enabled: boolean;
};

const projectAdminInclude = {
  user: {
    select: {
      userId: true,
      firstName: true,
      lastName: true,
      email: true,
      birthday: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      state: true,
      country: true,
      zipCode: true,
      hackatimeAccount: true,
      hackatimeStartDate: true,
      slackUserId: true,
      referralCode: true,
      referredByUserId: true,
      isFraud: true,
      isSus: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  submissions: {
    orderBy: { createdAt: 'desc' },
  },
} as const;

// Hour recalculation needs the owner's Hackatime OAuth token. Load it only for
// that, never for anything returned to the admin UI (docs/data-scoping.md).
const projectRecalcInclude = {
  ...projectAdminInclude,
  user: {
    select: { ...projectAdminInclude.user.select, hackatimeAccessToken: true },
  },
} as const;

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private slackService: SlackService,
    private manifestService: ManifestService,
    private metricsService: MetricsService,
    private fraudReviewService: FraudReviewService,
    private streakService: StreakService,
    private hackatimeService: HackatimeService,
    private loopsService: LoopsService,
    private balanceService: BalanceService,
    private airtableService: AirtableService,
  ) {}

  async getAllSubmissions(projectId?: number) {
    const submissions = await this.prisma.submission.findMany({
      where: projectId ? { projectId } : undefined,
      include: {
        project: {
          include: {
            user: {
              select: {
                userId: true,
                firstName: true,
                lastName: true,
                email: true,
                birthday: true,
                addressLine1: true,
                addressLine2: true,
                city: true,
                state: true,
                country: true,
                zipCode: true,
                hackatimeAccount: true,
                referralCode: true,
                referredByUserId: true,
                airtableRecId: true,
                isFraud: true,
                isSus: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return submissions.map((s) => ({
      ...s,
      airtableRecordUrl: this.airtableRecordUrl(s.airtableRecId),
    }));
  }

  // Deep link into the Approved Projects table for a synced submission.
  private airtableRecordUrl(recId: string | null): string | null {
    const baseId = process.env.YSWS_BASE_ID;
    const tableId = process.env.YSWS_APPROVED_PROJECTS_TABLE_ID;
    if (!recId || !baseId || !tableId) return null;
    return `https://airtable.com/${baseId}/${tableId}/${recId}`;
  }

  /**
   * Superadmin edit of a submission's snapshot fields. Only writes fields that
   * actually changed, and records them in the submission audit log so the
   * change shows up in the project timeline.
   */
  async updateSubmission(
    submissionId: number,
    dto: {
      description?: string | null;
      playableUrl?: string | null;
      repoUrl?: string | null;
      screenshotUrl?: string | null;
      hackatimeHours?: number;
    },
    adminUserId: number,
  ) {
    const existing = await this.prisma.submission.findUnique({
      where: { submissionId },
    });
    if (!existing) {
      throw new NotFoundException('Submission not found');
    }

    const data: Prisma.SubmissionUpdateInput = {};
    const changes: Record<string, unknown> = {};
    const stringFields = ['description', 'playableUrl', 'repoUrl', 'screenshotUrl'] as const;
    for (const field of stringFields) {
      const next = dto[field];
      if (next !== undefined && next !== existing[field]) {
        data[field] = next;
        changes[field] = { from: existing[field], to: next };
      }
    }
    if (
      dto.hackatimeHours !== undefined &&
      dto.hackatimeHours !== existing.hackatimeHours
    ) {
      data.hackatimeHours = dto.hackatimeHours;
      changes.hackatimeHours = {
        from: existing.hackatimeHours,
        to: dto.hackatimeHours,
      };
    }

    if (Object.keys(changes).length > 0) {
      await this.prisma.submission.update({
        where: { submissionId },
        data,
      });
      await this.prisma.submissionAuditLog.create({
        data: {
          submissionId,
          adminId: adminUserId ?? null,
          action: AUDIT_ACTIONS.update,
          changes: changes as any,
        },
      });
    }

    // Same shape as getAllSubmissions so the client can swap it in directly.
    const updated = await this.prisma.submission.findUniqueOrThrow({
      where: { submissionId },
      include: {
        project: {
          include: {
            user: {
              select: {
                userId: true,
                firstName: true,
                lastName: true,
                email: true,
                birthday: true,
                addressLine1: true,
                addressLine2: true,
                city: true,
                state: true,
                country: true,
                zipCode: true,
                hackatimeAccount: true,
                referralCode: true,
                referredByUserId: true,
                airtableRecId: true,
                isFraud: true,
                isSus: true,
                createdAt: true,
                updatedAt: true,
              },
            },
          },
        },
      },
    });
    return {
      ...updated,
      airtableRecordUrl: this.airtableRecordUrl(updated.airtableRecId),
    };
  }

  async unlockProject(projectId: number, adminUserId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const updatedProject = await this.prisma.project.update({
      where: { projectId },
      data: {
        isLocked: false,
      },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        submissions: true,
      },
    });

    return updatedProject;
  }

  /**
   * Slim project list for the admin projects index. The old shape included the
   * full owner row (address, birthday, Hackatime tokens) and every submission
   * per project, which made the response grow with total submission volume.
   * The index only ever renders the latest submission and a count, so that's
   * all this returns — full detail stays on getProject(:id).
   */
  async getAllProjects() {
    const projects = await this.prisma.project.findMany({
      select: {
        projectId: true,
        projectTitle: true,
        description: true,
        projectType: true,
        nowHackatimeHours: true,
        approvedHours: true,
        playableUrl: true,
        repoUrl: true,
        isLocked: true,
        permReject: true,
        joeProjectId: true,
        joeFraudPassed: true,
        joeReviewResult: true,
        joeTrustScore: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
            slackUserId: true,
            slackUsername: true,
            isFraud: true,
            isSus: true,
            hackatimeStartDate: true,
          },
        },
        submissions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            submissionId: true,
            approvalStatus: true,
            approvedHours: true,
            createdAt: true,
          },
        },
        _count: { select: { submissions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Airtable record ids live on submissions (only approved ones carry one),
    // and a project can have several across reships. Grouped in a separate
    // query so the main one keeps its take-1 latest-submission shape.
    const airtableRecs = await this.prisma.submission.findMany({
      where: { airtableRecId: { not: null } },
      select: { projectId: true, airtableRecId: true },
    });
    const airtableByProject = new Map<number, string[]>();
    for (const rec of airtableRecs) {
      const list = airtableByProject.get(rec.projectId) ?? [];
      list.push(rec.airtableRecId!);
      airtableByProject.set(rec.projectId, list);
    }

    return projects.map(({ _count, submissions, ...project }) => ({
      ...project,
      latestSubmission: submissions[0] ?? null,
      submissionCount: _count.submissions,
      airtableRecIds: airtableByProject.get(project.projectId) ?? [],
    }));
  }

  /**
   * Walks every non-deleted project with a codeUrl and asks Manifest whether
   * the same codeUrl has been submitted to other YSWS programs. Returns the
   * sum of other-YSWS hoursShipped (excluding our own program) per project so the admin UI can sort /
   * filter for "double-dipped" projects.
   *
   * Lookups run with a small concurrency cap to avoid hammering the Manifest
   * service. Projects whose codeUrl isn't registered on Manifest (404) get
   * priorYswsHoursShipped=0 and are omitted from the response — only entries
   * with > 0 are returned, so the frontend can treat absence as "clean".
   *
   * The sweep makes one Manifest HTTP call per project, so results are cached
   * in-process for MANIFEST_SUMMARY_TTL_MS and concurrent callers share a
   * single in-flight sweep. Pass forceRefresh to bypass the cache.
   */
  private static readonly MANIFEST_SUMMARY_TTL_MS = 30 * 60 * 1000;
  private manifestSummaryCache: {
    data: ManifestSummary;
    expiresAt: number;
  } | null = null;
  private manifestSummaryInFlight: Promise<ManifestSummary> | null = null;

  async getProjectsManifestSummary(forceRefresh = false): Promise<ManifestSummary> {
    if (
      !forceRefresh &&
      this.manifestSummaryCache &&
      this.manifestSummaryCache.expiresAt > Date.now()
    ) {
      return this.manifestSummaryCache.data;
    }
    if (!forceRefresh && this.manifestSummaryInFlight) {
      return this.manifestSummaryInFlight;
    }

    const inFlight = this.computeProjectsManifestSummary()
      .then((data) => {
        this.manifestSummaryCache = {
          data,
          expiresAt: Date.now() + AdminService.MANIFEST_SUMMARY_TTL_MS,
        };
        return data;
      })
      .finally(() => {
        this.manifestSummaryInFlight = null;
      });
    this.manifestSummaryInFlight = inFlight;
    return inFlight;
  }

  private async computeProjectsManifestSummary(): Promise<ManifestSummary> {
    if (!this.manifestService.isEnabled()) {
      return { entries: [], enabled: false };
    }

    const projects = await this.prisma.project.findMany({
      where: { deletedAt: null, repoUrl: { not: null } },
      select: { projectId: true, repoUrl: true },
    });

    const CONCURRENCY = 8;
    const entries: {
      projectId: number;
      priorYswsHoursShipped: number;
      priorYswsNames: string[];
    }[] = [];

    let cursor = 0;
    const workers = Array.from({ length: CONCURRENCY }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= projects.length) return;
        const { projectId, repoUrl } = projects[i];
        if (!repoUrl) continue;
        const manifest = await this.manifestService.lookup(repoUrl);
        if (!manifest) continue;
        const otherYsws = (manifest.submissions ?? []).filter(
          (s) => !isOwnYsws(s.yswsName),
        );
        const priorYswsHoursShipped = otherYsws.reduce(
          (sum, s) => sum + (s.hoursShipped ?? 0),
          0,
        );
        if (priorYswsHoursShipped <= 0) continue;
        const priorYswsNames = Array.from(
          new Set(
            otherYsws
              .map((s) => s.yswsName)
              .filter((n): n is string => !!n),
          ),
        );
        entries.push({ projectId, priorYswsHoursShipped, priorYswsNames });
      }
    });
    await Promise.all(workers);

    return { entries, enabled: true };
  }

  async getProject(projectId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      include: projectAdminInclude,
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    return project;
  }

  async updateProject(
    projectId: number,
    dto: {
      projectTitle?: string;
      projectType?: string;
      description?: string | null;
      playableUrl?: string | null;
      repoUrl?: string | null;
      readmeUrl?: string | null;
      journalUrl?: string | null;
      screenshotUrl?: string | null;
      nowHackatimeProjects?: string[];
      adminComment?: string | null;
      hoursJustification?: string | null;
      approvedHours?: number | null;
      isLocked?: boolean;
      permReject?: boolean;
    },
    adminUserId?: number,
  ) {
    const existing = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        projectId: true,
        userId: true,
        nowHackatimeProjects: true,
        repoUrl: true,
        permReject: true,
        submissions: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: { submissionId: true, hoursJustification: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException('Project not found');
    }

    // Same rule as the review paths: nobody credits hours to their own
    // project, superadmin included. Everything else on your own project
    // (title, links, notes) is fine to touch here.
    if (
      dto.approvedHours !== undefined &&
      adminUserId !== undefined &&
      existing.userId === adminUserId
    ) {
      throw new ForbiddenException(
        "You can't change approved hours on your own project",
      );
    }

    const data: Record<string, any> = {};
    const keys = [
      'projectTitle',
      'projectType',
      'description',
      'playableUrl',
      'repoUrl',
      'readmeUrl',
      'journalUrl',
      'screenshotUrl',
      'adminComment',
      'hoursJustification',
      'approvedHours',
      'isLocked',
    ] as const;
    for (const key of keys) {
      if (dto[key] !== undefined) {
        const value = dto[key] as any;
        data[key] = typeof value === 'string' && value.trim() === '' ? null : value;
      }
    }

    // Perm-reject toggle. Just a boolean — the user-visible reason already
    // lives on the latest submission's hoursJustification (set during review or
    // by the secondary fraud-review flow). Enabling requires that reason to be
    // present so users aren't told "permanently rejected" with no explanation.
    let permRejectAuditAction: 'perm_reject' | 'perm_reject_cleared' | null = null;
    if (dto.permReject !== undefined && dto.permReject !== existing.permReject) {
      if (dto.permReject === true) {
        const latest = existing.submissions[0];
        const latestReason = latest?.hoursJustification?.trim();
        if (!latest || !latestReason) {
          throw new BadRequestException(
            'Cannot enable permReject: the latest submission has no user-visible reason. Set reviewer feedback on the submission first (via the review page or fraud-review flow).',
          );
        }
        permRejectAuditAction = AUDIT_ACTIONS.permReject;
      } else {
        permRejectAuditAction = AUDIT_ACTIONS.permRejectCleared;
      }
      data.permReject = dto.permReject;
    }

    let hackatimeProjectsChanged = false;
    if (dto.nowHackatimeProjects !== undefined) {
      const next = Array.from(
        new Set(dto.nowHackatimeProjects.map((n) => n.trim()).filter(Boolean)),
      );
      const prev = existing.nowHackatimeProjects ?? [];
      const sameLength = prev.length === next.length;
      const sameContent = sameLength && prev.every((n) => next.includes(n));
      if (!sameContent) {
        data.nowHackatimeProjects = next;
        hackatimeProjectsChanged = true;
      }
    }

    await this.prisma.project.update({
      where: { projectId },
      data,
    });

    if (permRejectAuditAction && existing.submissions[0]) {
      await this.prisma.submissionAuditLog.create({
        data: {
          submissionId: existing.submissions[0].submissionId,
          adminId: adminUserId ?? null,
          action: permRejectAuditAction,
          changes: {} as any,
        },
      });
    }

    if (hackatimeProjectsChanged) {
      try {
        await this.recalculateProjectHours(projectId, false);
      } catch {
        // best-effort; caller sees updated fields even if recalc fails
      }
    }

    if (
      data.repoUrl !== undefined &&
      data.repoUrl &&
      data.repoUrl !== existing.repoUrl
    ) {
      this.manifestService.createDraft(data.repoUrl).catch(() => {});
    }

    return this.getProject(projectId);
  }

  async listProjectOwnerHackatimeProjects(projectId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        projectId: true,
        nowHackatimeProjects: true,
        user: {
          select: {
            hackatimeAccount: true,
            hackatimeStartDate: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (!project.user.hackatimeAccount) {
      return {
        projects: [],
        linked: project.nowHackatimeProjects ?? [],
        hackatimeAccount: null,
        hackatimeStartDate: null,
      };
    }

    const baseUrl =
      process.env.HACKATIME_ADMIN_API_URL ||
      'https://hackatime.hackclub.com/api/admin/v1';
    const apiKey = process.env.HACKATIME_API_KEY;

    const { projectsMap } = await this.fetchHackatimeProjectsData(
      project.user.hackatimeAccount,
      baseUrl,
      apiKey,
    );

    const cutoff =
      project.user.hackatimeStartDate ??
      new Date(process.env.HACKATIME_CUTOFF_DATE || '2026-10-01T00:00:00Z');

    const names = Array.from(projectsMap.keys());
    const filtered = await this.fetchHackatimeProjectDurationsAfterDate(
      project.user.hackatimeAccount,
      names,
      baseUrl,
      apiKey,
      cutoff,
    );

    const projects = names
      .map((name) => ({
        name,
        totalHours:
          Math.round(((filtered.get(name) ?? 0) / 3600) * 10) / 10,
      }))
      .sort((a, b) => b.totalHours - a.totalHours);

    return {
      projects,
      linked: project.nowHackatimeProjects ?? [],
      hackatimeAccount: project.user.hackatimeAccount,
      hackatimeStartDate: project.user.hackatimeStartDate,
    };
  }

  async recalculateProjectHours(projectId: number, strict = true) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      include: projectRecalcInclude,
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const result = await this.recalculateProjectInternal(project, { strict });

    if (!result?.project) {
      throw new BadRequestException('Unable to recalculate project hours');
    }

    return result;
  }

  async recalculateAllProjects() {
    const projects = await this.prisma.project.findMany({
      where: { deletedAt: null },
      include: projectRecalcInclude,
    });

    const updated: Array<{ projectId: number; nowHackatimeHours: number }> = [];
    const skipped: Array<{ projectId: number; reason: string }> = [];
    const errors: Array<{ projectId: number; message: string }> = [];

    for (const project of projects) {
      try {
        const result = await this.recalculateProjectInternal(project, {
          strict: false,
        });

        if (result?.project) {
          updated.push({
            projectId: result.project.projectId,
            nowHackatimeHours: result.project.nowHackatimeHours ?? 0,
          });
        } else if (result?.skipped) {
          skipped.push({
            projectId: project.projectId,
            reason: result.reason,
          });
        }
      } catch (error) {
        errors.push({
          projectId: project.projectId,
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return {
      processed: projects.length,
      updated: updated.length,
      skipped,
      errors,
    };
  }

  async getTotals() {
    const [
      hackatimeAggregate,
      approvedAggregate,
      totalUsers,
      totalProjects,
      submittedProjects,
    ] = await Promise.all([
      this.prisma.project.aggregate({
        where: { deletedAt: null },
        _sum: { nowHackatimeHours: true },
      }),
      this.prisma.project.aggregate({
        where: { deletedAt: null },
        _sum: { approvedHours: true },
      }),
      this.prisma.user.count(),
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.project.findMany({
        where: {
          deletedAt: null,
          submissions: {
            some: {},
          },
        },
        select: {
          nowHackatimeHours: true,
        },
      }),
    ]);

    const totalSubmittedHackatimeHours = submittedProjects.reduce(
      (sum, project) => sum + (project.nowHackatimeHours ?? 0),
      0,
    );

    return {
      totals: {
        totalHackatimeHours: hackatimeAggregate._sum.nowHackatimeHours ?? 0,
        totalApprovedHours: approvedAggregate._sum.approvedHours ?? 0,
        totalUsers,
        totalProjects,
        totalSubmittedHackatimeHours,
      },
    };
  }

  /**
   * Dashboard stats are a fan-out of heavy aggregation queries (funnel,
   * signups CTEs, UTM groupBys, historical series), so results are cached
   * in-process for STATS_TTL_MS and concurrent callers share one in-flight
   * computation. `generatedAt` tells the UI how fresh the payload is;
   * forceRefresh (the admin home "Refresh" button) bypasses the cache.
   */
  private static readonly STATS_TTL_MS = 5 * 60 * 1000;
  private statsCache: { data: any; expiresAt: number } | null = null;
  private statsInFlight: Promise<any> | null = null;

  async getStats(forceRefresh = false) {
    if (
      !forceRefresh &&
      this.statsCache &&
      this.statsCache.expiresAt > Date.now()
    ) {
      return this.statsCache.data;
    }
    if (!forceRefresh && this.statsInFlight) {
      return this.statsInFlight;
    }

    const inFlight = this.computeStats()
      .then((data) => {
        this.statsCache = {
          data,
          expiresAt: Date.now() + AdminService.STATS_TTL_MS,
        };
        return data;
      })
      .finally(() => {
        this.statsInFlight = null;
      });
    this.statsInFlight = inFlight;
    return inFlight;
  }

  private async computeStats() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 30);
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 7);

    const [
      funnel,
      userGrowth,
      reviewStats,
      reviewProjects,
      signups,
      utm,
      historical,
      projects,
    ] = await Promise.all([
      this.computeFunnel(),
      this.computeUserGrowth(thirtyDaysAgo, sevenDaysAgo),
      this.metricsService.computeReviewTimings(),
      this.metricsService.computeReviewProjects(),
      this.computeSignups(),
      this.computeUtm(),
      this.metricsService.computeHistorical(thirtyDaysAgo),
      this.computeProjectHackatimeCounts(),
    ]);

    // The latest historical DAU snapshot is yesterday (cron runs at midnight
    // UTC and snapshots the prior day). Today is mid-stream and not in the
    // snapshot table, so this is genuinely yesterday's count.
    const dauData = historical.dau;
    const dauYesterday = dauData.length > 0 ? dauData[dauData.length - 1].value : 0;
    const last7Dau = dauData.slice(-7);
    const last30Dau = dauData;
    const avg7 = last7Dau.length > 0 ? last7Dau.reduce((s, d) => s + d.value, 0) / last7Dau.length : 0;
    const avg30 = last30Dau.length > 0 ? last30Dau.reduce((s, d) => s + d.value, 0) / last30Dau.length : 0;
    const prev7Dau = dauData.slice(-14, -7);
    const avgPrev7 = prev7Dau.length > 0 ? prev7Dau.reduce((s, d) => s + d.value, 0) / prev7Dau.length : 0;
    const dauGrowthPercent = avgPrev7 > 0
      ? Math.round(((avg7 - avgPrev7) / avgPrev7) * 10000) / 100
      : 0;

    const dau = {
      yesterday: dauYesterday,
      avg7: Math.round(avg7 * 10) / 10,
      avg30: Math.round(avg30 * 10) / 10,
      growthPercent7: dauGrowthPercent,
    };

    return {
      funnel,
      userGrowth,
      reviewStats,
      reviewProjects,
      signups,
      utm,
      historical,
      dau,
      projects,
      generatedAt: new Date().toISOString(),
    };
  }

  private async computeProjectHackatimeCounts() {
    // Project.nowHackatimeProjects is a String[]; "linked" means it has at
    // least one element.
    const [total, withHackatime] = await Promise.all([
      this.prisma.project.count({ where: { deletedAt: null } }),
      this.prisma.project.count({
        where: { deletedAt: null, nowHackatimeProjects: { isEmpty: false } },
      }),
    ]);
    return {
      total,
      withHackatime,
      withoutHackatime: total - withHackatime,
    };
  }

  private async computeFunnel() {
    const [
      totalUsers,
      hasHackatime,
      createdProject,
      linkedHackatimeProject,
      project10PlusHours,
      atLeast1Submission,
      submitted10PlusHours,
      atLeast1ApprovedHour,
      approved10Plus,
      approved60Plus,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { hackatimeAccount: { not: null } } }),
      this.prisma.user.count({ where: { projects: { some: { deletedAt: null } } } }),
      this.prisma.user.count({
        where: { projects: { some: { deletedAt: null, nowHackatimeProjects: { isEmpty: false } } } },
      }),
      this.prisma.user.count({
        where: { projects: { some: { deletedAt: null, nowHackatimeHours: { gte: 10 } } } },
      }),
      this.prisma.user.count({
        where: { projects: { some: { deletedAt: null, submissions: { some: {} } } } },
      }),
      this.countUsersWithSubmittedHoursGte(10),
      this.prisma.user.count({
        where: { projects: { some: { deletedAt: null, approvedHours: { gte: 1 } } } },
      }),
      this.countUsersWithApprovedHoursGte(10),
      this.countUsersWithApprovedHoursGte(60),
    ]);

    return {
      totalUsers,
      hasHackatime,
      createdProject,
      linkedHackatimeProject,
      project10PlusHours,
      atLeast1Submission,
      submitted10PlusHours,
      atLeast1ApprovedHour,
      approved10Plus,
      approved60Plus,
    };
  }

  private async countUsersWithApprovedHoursGte(threshold: number): Promise<number> {
    const result = await this.prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM (
        SELECT u.user_id
        FROM users u
        INNER JOIN projects p ON p.user_id = u.user_id
        WHERE p.deleted_at IS NULL
        GROUP BY u.user_id
        HAVING COALESCE(SUM(p.approved_hours), 0) >= ${threshold}
      ) sub
    `;
    return Number(result[0]?.count ?? 0);
  }

  // SUM(now_hackatime_hours) restricted to projects whose latest submission
  // isn't rejected. Matches the `submittedExcludingRejected` distribution mode
  // so the funnel step and chart agree on the approved→rejected case.
  private async countUsersWithSubmittedHoursGte(threshold: number): Promise<number> {
    const result = await this.prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) as count FROM (
        SELECT p.user_id
        FROM projects p
        WHERE p.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM submissions s
            WHERE s.project_id = p.project_id
              AND s.approval_status <> 'rejected'
              AND s.created_at = (
                SELECT MAX(s2.created_at) FROM submissions s2
                WHERE s2.project_id = p.project_id
              )
          )
        GROUP BY p.user_id
        HAVING COALESCE(SUM(p.now_hackatime_hours), 0) >= ${threshold}
      ) sub
    `;
    return Number(result[0]?.count ?? 0);
  }

  private async computeUserGrowth(thirtyDaysAgo: Date, sevenDaysAgo: Date) {
    const [totalUsers, newLast30Days, newLast7Days] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
      this.prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    ]);

    const olderUsers = totalUsers - newLast7Days;
    const growthPercent = olderUsers > 0
      ? Math.round((newLast7Days / olderUsers) * 10000) / 100
      : 0;

    return { totalUsers, newLast30Days, newLast7Days, growthPercent };
  }


  private async computeSignups() {
    const total = await this.prisma.user.count();
    return { total };
  }

  private async computeUtm() {
    const [groups, onboardedGroups, shipped10hGroups] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['utmSource'],
        _count: { _all: true },
        where: { utmSource: { not: null } },
        orderBy: { _count: { utmSource: 'desc' } },
      }),
      this.prisma.user.groupBy({
        by: ['utmSource'],
        _count: { _all: true },
        where: { utmSource: { not: null }, onboardComplete: true },
      }),
      this.prisma.user.groupBy({
        by: ['utmSource'],
        _count: { _all: true },
        where: {
          utmSource: { not: null },
          projects: { some: { deletedAt: null, nowHackatimeHours: { gte: 10 } } },
        },
      }),
    ]);

    const onboardedBySource = new Map(
      onboardedGroups.map((g) => [g.utmSource!, g._count._all]),
    );
    const shipped10hBySource = new Map(
      shipped10hGroups.map((g) => [g.utmSource!, g._count._all]),
    );

    return {
      sources: groups.map((g) => ({
        source: g.utmSource!,
        count: g._count._all,
        onboardedCount: onboardedBySource.get(g.utmSource!) ?? 0,
        shipped10HoursCount: shipped10hBySource.get(g.utmSource!) ?? 0,
      })),
    };
  }


  async deleteProject(projectId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    await this.prisma.project.delete({
      where: { projectId },
    });

    return { deleted: true, projectId };
  }

  /**
   * Paginated user list for the admin users index. Search and sort happen in
   * the database so the response stays one page — the previous version
   * returned every user with every project and every submission, which is
   * what made the admin users page crawl.
   *
   * Sorting is done in raw SQL because the streak sorts need lazy decay
   * applied (see StreakService.applyLazyDecay): rows the streak cron hasn't
   * touched keep a stale currentStreak, and ordering by the raw column would
   * float users at the top whose displayed streak is 0. The CASE mirrors the
   * decay rule (streak survives while last_active_date is today or
   * yesterday), approximated in UTC — per-user timezones can shift a
   * boundary case by a day in ranking, but the displayed value is always the
   * JS-decayed one.
   */
  async getAllUsers(
    opts: {
      page?: number;
      limit?: number;
      q?: string;
      sort?: AdminUserSort;
    } = {},
  ) {
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const limit = Math.min(200, Math.max(1, Math.floor(opts.limit ?? 50)));
    const sort: AdminUserSort = opts.sort ?? 'recent';

    // Every whitespace-separated token must match at least one identity
    // field, so "jane doe" matches firstName=Jane lastName=Doe. Slack
    // usernames are opt-in: only an @-prefixed token matches them (and
    // matches nothing else), so plain-name queries don't drag in Slack
    // handle noise.
    const tokens = (opts.q ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 5);
    const tokenFilters = tokens.map((token) => {
      // Any @-token is slack-username-only — a bare "@" must not fall through
      // to the plain path, where it would substring-match every email.
      if (token.startsWith('@')) {
        const like = `%${token.slice(1)}%`;
        return Prisma.sql`(u.slack_username ILIKE ${like})`;
      }
      const like = `%${token}%`;
      return Prisma.sql`(u.first_name ILIKE ${like} OR u.last_name ILIKE ${like} OR u.email ILIKE ${like} OR u.slack_user_id ILIKE ${like} OR u.hackatime_account ILIKE ${like})`;
    });
    const whereSql = tokenFilters.length
      ? Prisma.sql`WHERE ${Prisma.join(tokenFilters, ' AND ')}`
      : Prisma.empty;

    const decayedStreak = Prisma.sql`CASE WHEN u.last_active_date >= (CURRENT_DATE - INTERVAL '1 day') THEN u.current_streak ELSE 0 END`;
    const orderSql =
      sort === 'streak-desc'
        ? Prisma.sql`${decayedStreak} DESC, u.created_at DESC`
        : sort === 'streak-asc'
          ? Prisma.sql`${decayedStreak} ASC, u.created_at DESC`
          : sort === 'longest-desc'
            ? Prisma.sql`u.longest_streak DESC, u.created_at DESC`
            : Prisma.sql`u.created_at DESC`;

    const [countRows, idRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: bigint }>>(
        Prisma.sql`SELECT COUNT(*) AS total FROM users u ${whereSql}`,
      ),
      this.prisma.$queryRaw<Array<{ user_id: number }>>(
        Prisma.sql`
          SELECT u.user_id
          FROM users u
          ${whereSql}
          ORDER BY ${orderSql}
          LIMIT ${limit} OFFSET ${(page - 1) * limit}
        `,
      ),
    ]);

    const total = Number(countRows[0]?.total ?? 0);
    const ids = idRows.map((row) => Number(row.user_id));

    if (!ids.length) {
      return { users: [], total, page, limit };
    }

    // Balance = approved hours earned minus unrefunded ledger spend, grouped
    // per user so the page costs two aggregates instead of one per row. Must
    // mirror BalanceService.getUserBalance so admins see the same number the
    // shop enforces.
    const [users, earnedRows, spentRows] = await Promise.all([
      this.prisma.user.findMany({
        where: { userId: { in: ids } },
        // Rows are spread into the response; the OAuth token never leaves
        // the Hackatime service.
        omit: { hackatimeAccessToken: true },
        include: {
          projects: {
            select: {
              projectId: true,
              projectTitle: true,
              projectType: true,
              nowHackatimeHours: true,
              approvedHours: true,
              isLocked: true,
              createdAt: true,
              deletedAt: true,
              submissions: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  submissionId: true,
                  approvalStatus: true,
                  approvedHours: true,
                  hackatimeHours: true,
                  createdAt: true,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
          },
        },
      }),
      this.prisma.project.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, deletedAt: null },
        _sum: { approvedHours: true },
      }),
      this.prisma.transaction.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, refundedAt: null },
        _sum: { cost: true },
      }),
    ]);

    const earnedById = new Map(
      earnedRows.map((r) => [r.userId, r._sum.approvedHours ?? 0]),
    );
    const spentById = new Map(
      spentRows.map((r) => [r.userId, r._sum.cost ?? 0]),
    );

    const byId = new Map(users.map((u) => [u.userId, u]));

    return {
      // Apply lazy decay so admins see the same currentStreak value the user
      // sees on /app — stale reads collapse to 0 without mutating the row.
      users: ids
        .map((id) => byId.get(id))
        .filter((u): u is NonNullable<typeof u> => Boolean(u))
        .map((u) => {
          const totalApprovedHours = earnedById.get(u.userId) ?? 0;
          const totalSpent = spentById.get(u.userId) ?? 0;
          // Hour funnel totals over non-deleted projects: live Hackatime
          // tracked time, and hours on each project's latest submission
          // (what's been put up for review, regardless of verdict).
          const activeProjects = u.projects.filter((p) => !p.deletedAt);
          const totalHackatimeHours =
            Math.round(
              activeProjects.reduce(
                (sum, p) => sum + (p.nowHackatimeHours ?? 0),
                0,
              ) * 10,
            ) / 10;
          const totalSubmittedHours =
            Math.round(
              activeProjects.reduce(
                (sum, p) => sum + (p.submissions[0]?.hackatimeHours ?? 0),
                0,
              ) * 10,
            ) / 10;
          return {
            ...u,
            currentStreak: this.streakService.applyLazyDecay({
              currentStreak: u.currentStreak,
              lastActiveDate: u.lastActiveDate,
              timezone: u.timezone,
            }),
            totalHackatimeHours,
            totalSubmittedHours,
            totalApprovedHours,
            totalSpent,
            balance: Math.round((totalApprovedHours - totalSpent) * 10) / 10,
          };
        }),
      total,
      page,
      limit,
    };
  }

  async getReviewerLeaderboard() {
    // Count by the reviewer's own decision (reviewPassed), not the finalized
    // approvalStatus — a reviewer earns credit the moment they approve/reject,
    // regardless of whether the fraud (Joe) gate has resolved yet.
    const reviewedSubmissions = await this.prisma.submission.findMany({
      where: {
        reviewedBy: { not: null },
        reviewPassed: { not: null },
      },
      select: {
        reviewedBy: true,
        reviewPassed: true,
        reviewedAt: true,
      },
    });

    const reviewerStats = new Map<
      string,
      {
        approved: number;
        rejected: number;
        total: number;
        lastReviewedAt: Date | null;
      }
    >();

    for (const submission of reviewedSubmissions) {
      if (!submission.reviewedBy) continue;

      const stats = reviewerStats.get(submission.reviewedBy) || {
        approved: 0,
        rejected: 0,
        total: 0,
        lastReviewedAt: null,
      };

      if (submission.reviewPassed === true) {
        stats.approved++;
      } else if (submission.reviewPassed === false) {
        stats.rejected++;
      }
      stats.total++;

      if (
        submission.reviewedAt &&
        (!stats.lastReviewedAt || submission.reviewedAt > stats.lastReviewedAt)
      ) {
        stats.lastReviewedAt = submission.reviewedAt;
      }

      reviewerStats.set(submission.reviewedBy, stats);
    }

    const reviewerUserIds = Array.from(reviewerStats.keys())
      .map((id) => parseInt(id))
      .filter((id) => !isNaN(id));

    const reviewerUsers = await this.prisma.user.findMany({
      where: { userId: { in: reviewerUserIds } },
      select: {
        userId: true,
        firstName: true,
        lastName: true,
        email: true,
      },
    });

    const userMap = new Map(reviewerUsers.map((u) => [u.userId.toString(), u]));

    const leaderboard = Array.from(reviewerStats.entries()).map(
      ([reviewerId, stats]) => {
        const user = userMap.get(reviewerId);
        return {
          reviewerId,
          firstName: user?.firstName || null,
          lastName: user?.lastName || null,
          email: user?.email || null,
          approved: stats.approved,
          rejected: stats.rejected,
          total: stats.total,
          lastReviewedAt: stats.lastReviewedAt,
        };
      },
    );

    leaderboard.sort((a, b) => b.total - a.total);

    return leaderboard;
  }

  /**
   * Bans, fraud/sus flags and IDV bypass can't target yourself, and only a
   * superadmin can apply them to an admin or superadmin. Mirrors the guards
   * on updateUserRoles — otherwise an admin could lock out the people able
   * to demote them, or clear their own flags.
   */
  private assertCanModerate(
    target: { userId: number; roles: string[] },
    actorId: number,
    actorRoles: string[] | undefined,
  ) {
    if (target.userId === actorId) {
      throw new BadRequestException(
        "You can't change this on your own account",
      );
    }
    const targetIsPrivileged =
      target.roles.includes(Role.Admin) ||
      target.roles.includes(Role.Superadmin);
    if (targetIsPrivileged && !actorRoles?.includes(Role.Superadmin)) {
      throw new ForbiddenException(
        'Only a superadmin can change this for an admin',
      );
    }
  }

  async toggleUserFraudFlag(
    userId: number,
    isFraud: boolean,
    actorId: number,
    actorRoles: string[] | undefined,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanModerate(user, actorId, actorRoles);

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data: { isFraud },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        isFraud: true,
      },
    });

    return updatedUser;
  }

  async toggleUserSusFlag(
    userId: number,
    isSus: boolean,
    actorId: number,
    actorRoles: string[] | undefined,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanModerate(user, actorId, actorRoles);

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data: { isSus },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        isSus: true,
      },
    });

    return updatedUser;
  }

  async toggleUserBypassIdv(
    userId: number,
    bypassIdv: boolean,
    actorId: number,
    actorRoles: string[] | undefined,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanModerate(user, actorId, actorRoles);

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data: { bypassIdv },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        bypassIdv: true,
      },
    });

    return updatedUser;
  }

  async setUserBan(
    userId: number,
    banned: boolean,
    reason: string | null | undefined,
    actorId: number,
    actorRoles: string[] | undefined,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }
    this.assertCanModerate(user, actorId, actorRoles);

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data: {
        banned,
        bannedAt: banned ? new Date() : null,
        bannedReason: banned ? (reason ?? null) : null,
      },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        banned: true,
        bannedReason: true,
        bannedAt: true,
      },
    });

    // Kill active sessions on ban so the block takes effect immediately
    // rather than waiting for the current session to expire.
    if (banned) {
      await this.prisma.userSession.deleteMany({ where: { userId } });
    }

    return updatedUser;
  }

  async updateUserSlackId(userId: number, slackUserId: string | null) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (slackUserId) {
      const existingLink = await this.prisma.user.findFirst({
        where: {
          slackUserId,
          NOT: { userId },
        },
      });

      if (existingLink) {
        throw new BadRequestException(
          `This Slack ID is already linked to user: ${existingLink.email}`,
        );
      }
    }

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data: { slackUserId },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        slackUserId: true,
      },
    });

    return updatedUser;
  }

  async updateUser(
    userId: number,
    dto: { hackatimeStartDate?: string | null },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const data: { hackatimeStartDate?: Date | null } = {};
    if (dto.hackatimeStartDate === null) {
      data.hackatimeStartDate = null;
    } else if (dto.hackatimeStartDate !== undefined) {
      const parsed = new Date(dto.hackatimeStartDate);
      if (isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid hackatimeStartDate');
      }
      data.hackatimeStartDate = parsed;
    }

    const updatedUser = await this.prisma.user.update({
      where: { userId },
      data,
      select: { userId: true, hackatimeStartDate: true },
    });

    const projects = await this.prisma.project.findMany({
      where: { userId, deletedAt: null },
      include: projectRecalcInclude,
    });

    let recalculatedProjects = 0;

    for (const project of projects) {
      try {
        const result = await this.recalculateProjectInternal(project, {
          strict: false,
        });
        if (result?.project) recalculatedProjects++;
      } catch {
        // swallow per-project failures; recalc is best-effort here
      }
    }

    return {
      userId: updatedUser.userId,
      hackatimeStartDate: updatedUser.hackatimeStartDate,
      recalculatedProjects,
    };
  }

  async lookupSlackByEmail(email: string) {
    const result = await this.slackService.lookupSlackUserByEmail(email);
    if (!result) {
      return { found: false, message: 'No Slack user found with this email' };
    }
    return { found: true, ...result };
  }

  async getSlackInfo(slackUserId: string) {
    const result = await this.slackService.getSlackUserInfo(slackUserId);
    if (!result) {
      return { found: false, message: 'Could not fetch Slack user info' };
    }
    return { found: true, ...result };
  }

  private async recalculateProjectInternal(
    project: {
      projectId: number;
      nowHackatimeProjects: string[] | null;
      user: {
        userId: number;
        firstName: string | null;
        lastName: string | null;
        email: string;
        hackatimeAccount: string | null;
        hackatimeAccessToken: string | null;
        hackatimeStartDate?: Date | null;
      };
    },
    options: { strict: boolean },
  ) {
    const { strict } = options;

    if (!project.user?.hackatimeAccount) {
      if (strict) {
        throw new BadRequestException('User has no hackatime account linked');
      }
      return {
        skipped: true as const,
        reason: 'missing_hackatime_account' as const,
      };
    }

    if (!project.user.hackatimeAccessToken) {
      // Legacy users from before OAuth was required have an account but no
      // token; the dedup endpoint can't authorize without one. Skip with a
      // clear reason rather than failing the whole sweep.
      if (strict) {
        throw new BadRequestException(
          'User has no Hackatime access token; ask them to relink Hackatime',
        );
      }
      return {
        skipped: true as const,
        reason: 'missing_hackatime_access_token' as const,
      };
    }

    const hackatimeProjects = project.nowHackatimeProjects || [];

    if (hackatimeProjects.length === 0) {
      const updated = await this.prisma.project.update({
        where: { projectId: project.projectId },
        data: { nowHackatimeHours: 0 },
        include: projectAdminInclude,
      });

      return { project: updated };
    }

    const recalculatedHours = await this.hackatimeService.calculateProjectHours(
      project.user,
      hackatimeProjects,
    );

    const updatedProject = await this.prisma.project.update({
      where: { projectId: project.projectId },
      data: { nowHackatimeHours: recalculatedHours },
      include: projectAdminInclude,
    });

    return { project: updatedProject };
  }

  private async fetchHackatimeProjectsData(
    hackatimeAccount: string,
    baseUrl: string,
    apiKey?: string,
  ) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const response = await fetch(
      `${baseUrl}/user/projects?id=${hackatimeAccount}`,
      {
        method: 'GET',
        headers,
      },
    );

    if (!response.ok) {
      throw new BadRequestException('Failed to fetch hackatime projects');
    }

    const rawData = await response.json();
    const projectsMap = new Map<string, number>();

    const addProject = (entry: any) => {
      if (typeof entry === 'string') {
        if (!projectsMap.has(entry)) {
          projectsMap.set(entry, 0);
        }
        return;
      }

      const name = entry?.name || entry?.projectName;

      if (typeof name === 'string') {
        const duration =
          typeof entry?.total_duration === 'number' ? entry.total_duration : 0;
        projectsMap.set(name, duration);
      }
    };

    if (Array.isArray(rawData)) {
      rawData.forEach(addProject);
    } else if (Array.isArray(rawData?.projects)) {
      rawData.projects.forEach(addProject);
    } else if (rawData?.name || rawData?.projectName) {
      addProject(rawData);
    }

    return { projectsMap };
  }

  private async fetchHackatimeProjectDurationsAfterDate(
    hackatimeAccount: string,
    projectNames: string[],
    baseUrl: string,
    apiKey?: string,
    cutoffDate: Date = new Date(
      process.env.HACKATIME_CUTOFF_DATE || '2026-10-01T00:00:00Z',
    ),
  ): Promise<Map<string, number>> {
    const startDate = cutoffDate.toISOString().split('T')[0];
    const uri = `https://hackatime.hackclub.com/api/v1/users/${hackatimeAccount}/stats?features=projects&start_date=${startDate}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const durationsMap = new Map<string, number>();

    for (const projectName of projectNames) {
      durationsMap.set(projectName, 0);
    }

    try {
      const response = await fetch(uri, {
        method: 'GET',
        headers,
      });

      if (response.ok) {
        const responseData = await response.json();
        const projects = responseData?.data?.projects;

        if (projects && Array.isArray(projects)) {
          for (const project of projects) {
            const name = project?.name;
            if (typeof name === 'string' && projectNames.includes(name)) {
              const duration =
                typeof project?.total_seconds === 'number'
                  ? project.total_seconds
                  : 0;
              durationsMap.set(name, duration);
            }
          }
        }
      }
    } catch (error) {
      console.error('Error fetching hackatime stats:', error);
    }

    return durationsMap;
  }

  async getGlobalSettings() {
    let settings = await this.prisma.globalSettings.findUnique({
      where: { id: 'global' },
    });

    // Create default settings if they don't exist
    if (!settings) {
      settings = await this.prisma.globalSettings.create({
        data: {
          id: 'global',
          submissionsFrozen: false,
        },
      });
    }

    return settings;
  }

  async toggleSubmissionsFrozen(isFrozen: boolean, adminUserId: number) {
    const settings = await this.prisma.globalSettings.upsert({
      where: { id: 'global' },
      update: {
        submissionsFrozen: isFrozen,
        submissionsFrozenAt: isFrozen ? new Date() : null,
        submissionsFrozenBy: isFrozen ? adminUserId.toString() : null,
      },
      create: {
        id: 'global',
        submissionsFrozen: isFrozen,
        submissionsFrozenAt: isFrozen ? new Date() : null,
        submissionsFrozenBy: isFrozen ? adminUserId.toString() : null,
      },
    });

    return settings;
  }

  async toggleTotalSubmissionsFrozen(isFrozen: boolean, adminUserId: number) {
    const settings = await this.prisma.globalSettings.upsert({
      where: { id: 'global' },
      update: {
        totalSubmissionsFrozen: isFrozen,
        totalSubmissionsFrozenAt: isFrozen ? new Date() : null,
        totalSubmissionsFrozenBy: isFrozen ? adminUserId.toString() : null,
      },
      create: {
        id: 'global',
        totalSubmissionsFrozen: isFrozen,
        totalSubmissionsFrozenAt: isFrozen ? new Date() : null,
        totalSubmissionsFrozenBy: isFrozen ? adminUserId.toString() : null,
      },
    });

    return settings;
  }

  // Resolve the raw whitelist ID array into user details for display. Preserves
  // the stored order and silently drops IDs whose users no longer exist.
  private async getWhitelistUsers(userIds: number[]) {
    if (!userIds.length) return [];
    const users = await this.prisma.user.findMany({
      where: { userId: { in: userIds } },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        slackUserId: true,
      },
    });
    const byId = new Map(users.map((u) => [u.userId, u]));
    return userIds.map((id) => byId.get(id)).filter((u) => u != null);
  }

  async toggleShopDisabled(isDisabled: boolean, adminUserId: number) {
    const settings = await this.prisma.globalSettings.upsert({
      where: { id: 'global' },
      update: {
        shopDisabled: isDisabled,
        shopDisabledAt: isDisabled ? new Date() : null,
        shopDisabledBy: isDisabled ? adminUserId.toString() : null,
      },
      create: {
        id: 'global',
        shopDisabled: isDisabled,
        shopDisabledAt: isDisabled ? new Date() : null,
        shopDisabledBy: isDisabled ? adminUserId.toString() : null,
      },
    });

    return settings;
  }

  async getSubmissionWhitelist() {
    return this.getWhitelist('submissionWhitelist');
  }

  async addToSubmissionWhitelist(input: {
    userId?: number;
    slackUserId?: string;
  }) {
    return this.addToWhitelist('submissionWhitelist', input);
  }

  async removeFromSubmissionWhitelist(userId: number) {
    return this.removeFromWhitelist('submissionWhitelist', userId);
  }

  async getShopWhitelist() {
    return this.getWhitelist('shopWhitelist');
  }

  async addToShopWhitelist(input: { userId?: number; slackUserId?: string }) {
    return this.addToWhitelist('shopWhitelist', input);
  }

  async removeFromShopWhitelist(userId: number) {
    return this.removeFromWhitelist('shopWhitelist', userId);
  }

  private async getWhitelist(field: WhitelistField) {
    const settings = await this.getGlobalSettings();
    return this.getWhitelistUsers(settings[field] ?? []);
  }

  private async addToWhitelist(
    field: WhitelistField,
    input: { userId?: number; slackUserId?: string },
  ) {
    let userId = input.userId;

    // Resolve a Slack user ID to a Horizons user when no userId was given.
    if (userId == null && input.slackUserId) {
      const user = await this.prisma.user.findUnique({
        where: { slackUserId: input.slackUserId.trim() },
        select: { userId: true },
      });
      if (!user) {
        throw new NotFoundException(
          `No user found with Slack ID "${input.slackUserId}".`,
        );
      }
      userId = user.userId;
    }

    if (userId == null) {
      throw new BadRequestException(
        'Provide either a userId or a slackUserId to add to the whitelist.',
      );
    }

    const target = await this.prisma.user.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!target) {
      throw new NotFoundException(`No user found with ID ${userId}.`);
    }

    const settings = await this.getGlobalSettings();
    const current = settings[field] ?? [];
    if (!current.includes(userId)) {
      await this.prisma.globalSettings.update({
        where: { id: 'global' },
        data: { [field]: { set: [...current, userId] } },
      });
    }

    return this.getWhitelist(field);
  }

  private async removeFromWhitelist(field: WhitelistField, userId: number) {
    const settings = await this.getGlobalSettings();
    const current = settings[field] ?? [];
    await this.prisma.globalSettings.update({
      where: { id: 'global' },
      data: { [field]: { set: current.filter((id) => id !== userId) } },
    });
    return this.getWhitelist(field);
  }

  async getPriorityUsers() {
    const priorityUsers = await this.prisma.$queryRaw<
      Array<{
        user_id: number;
        email: string;
        first_name: string | null;
        last_name: string | null;
        total_approved_hours: number;
        potential_hours_if_approved: number;
        reason: string;
      }>
    >`
      WITH projects_with_pending AS (
        SELECT DISTINCT p.project_id
        FROM projects p
        INNER JOIN submissions s ON s.project_id = p.project_id
        WHERE s.approval_status = 'pending' AND p.deleted_at IS NULL
      ),
      user_hours AS (
        SELECT
          u.user_id,
          u.email,
          u.first_name,
          u.last_name,
          COALESCE(SUM(p.approved_hours), 0) AS total_approved_hours,
          COALESCE(SUM(
            CASE
              WHEN pwp.project_id IS NOT NULL THEN COALESCE(p.now_hackatime_hours, 0)
              ELSE COALESCE(p.approved_hours, 0)
            END
          ), 0) AS potential_hours_if_approved
        FROM users u
        LEFT JOIN projects p ON p.user_id = u.user_id AND p.deleted_at IS NULL
        LEFT JOIN projects_with_pending pwp ON pwp.project_id = p.project_id
        GROUP BY u.user_id, u.email, u.first_name, u.last_name
      )
      SELECT
        user_id,
        email,
        first_name,
        last_name,
        total_approved_hours,
        potential_hours_if_approved,
        CASE
          WHEN potential_hours_if_approved >= 50 THEN 'Would reach 50+ if pending approved'
          ELSE 'Other'
        END AS reason
      FROM user_hours
      WHERE
        total_approved_hours < 50
        AND potential_hours_if_approved >= 50
      ORDER BY total_approved_hours DESC, potential_hours_if_approved DESC
    `;

    return priorityUsers.map((user) => ({
      userId: user.user_id,
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      totalApprovedHours: Number(user.total_approved_hours),
      potentialHoursIfApproved: Number(user.potential_hours_if_approved),
      reason: user.reason,
    }));
  }

  // Short-lived cache so the projects page (which loads the queue on every
  // visit) doesn't hammer the external Halceon service.
  private priorityQueueCache: {
    data: Array<{
      projectId: number;
      reason: string;
      decidedBy: string | null;
      decidedAt: number | null;
    }>;
    expiresAt: number;
  } | null = null;

  /**
   * Fetch the approved priority-review queue from the external Halceon service
   * and map each entry to a Horizons project id. Returns [] when the key is
   * unset or the upstream call fails, so the projects page degrades gracefully.
   */
  async getPriorityQueue() {
    if (this.priorityQueueCache && this.priorityQueueCache.expiresAt > Date.now()) {
      return this.priorityQueueCache.data;
    }

    const key = process.env.HALCEON_API_KEY;
    if (!key) {
      console.warn(
        'Priority queue not configured — set HALCEON_API_KEY to enable',
      );
      return [];
    }

    const baseUrl = (
      process.env.HALCEON_BASE_URL || 'https://queue.halceon.dev'
    ).replace(/\/$/, '');

    try {
      const response = await fetch(
        `${baseUrl}/api/priority-review/approved?key=${encodeURIComponent(key)}`,
      );
      if (!response.ok) {
        console.warn(
          `Priority queue fetch failed with status ${response.status}`,
        );
        return this.priorityQueueCache?.data ?? [];
      }

      const body = await response.json();
      const approved = Array.isArray(body?.approved) ? body.approved : [];
      const data = approved
        .filter((entry) => typeof entry?.project_id === 'number')
        .map((entry) => ({
          projectId: entry.project_id as number,
          reason: typeof entry?.reason === 'string' ? entry.reason : '',
          decidedBy:
            typeof entry?.decided_by === 'string' ? entry.decided_by : null,
          decidedAt:
            typeof entry?.decided_at === 'number' ? entry.decided_at : null,
        }));

      this.priorityQueueCache = {
        data,
        expiresAt: Date.now() + 60_000,
      };
      return data;
    } catch (err) {
      console.error('Failed to fetch priority queue:', err);
      return this.priorityQueueCache?.data ?? [];
    }
  }

  async searchUsers(query: string) {
    if (!query || query.trim().length < 2) {
      return [];
    }

    const searchTerm = query.trim();

    return this.prisma.user.findMany({
      where: {
        NOT: {
          roles: {
            hasSome: [
              'admin',
              'reviewer',
              'tier2_reviewer',
              'event_viewer',
              'superadmin',
            ],
          },
        },
        OR: [
          { email: { contains: searchTerm, mode: 'insensitive' } },
          { firstName: { contains: searchTerm, mode: 'insensitive' } },
          { lastName: { contains: searchTerm, mode: 'insensitive' } },
        ],
      },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        roles: true,
        createdAt: true,
      },
      take: 10,
      orderBy: { createdAt: 'desc' },
    });
  }

  async getElevatedUsers() {
    return this.prisma.user.findMany({
      where: {
        roles: {
            hasSome: [
              'admin',
              'reviewer',
              'tier2_reviewer',
              'event_viewer',
              'superadmin',
            ],
          },
      },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        roles: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateUserRoles(
    userId: number,
    roles: string[],
    requestingUserId: number,
  ) {
    if (userId === requestingUserId) {
      throw new BadRequestException('Cannot change your own roles');
    }

    // Normalize: dedupe and enforce the assignable set. Superadmin is never
    // assignable via this endpoint (it's all-encompassing and set out-of-band).
    const assignable = [
      'user',
      'admin',
      'reviewer',
      'tier2_reviewer',
      'event_viewer',
      'faq_editor',
    ];
    const nextRoles = [...new Set(roles)];

    if (nextRoles.length === 0) {
      throw new BadRequestException('At least one role is required');
    }

    if (nextRoles.some((r) => !assignable.includes(r))) {
      throw new ForbiddenException('Cannot assign that role');
    }

    const user = await this.prisma.user.findUnique({
      where: { userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.roles.includes('superadmin')) {
      throw new ForbiddenException("Cannot modify another superadmin's roles");
    }

    return this.prisma.user.update({
      where: { userId },
      data: { roles: nextRoles },
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        roles: true,
      },
    });
  }

  async getSubmissionAuditLogs(submissionId: number) {
    const submission = await this.prisma.submission.findUnique({
      where: { submissionId },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    const logs = await this.prisma.submissionAuditLog.findMany({
      where: { submissionId },
      orderBy: { createdAt: 'desc' },
    });

    // Resolve admin user info
    const adminIds = [...new Set(logs.map((l) => l.adminId))];
    const admins = await this.prisma.user.findMany({
      where: { userId: { in: adminIds } },
      select: { userId: true, firstName: true, lastName: true, email: true },
    });
    const adminMap = new Map(admins.map((a) => [a.userId, a]));

    return logs.map((log) => ({
      ...log,
      admin: adminMap.get(log.adminId) || null,
    }));
  }

  async getProjectTimeline(projectId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        submissions: {
          orderBy: { createdAt: 'asc' },
          include: {
            auditLogs: {
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    type TimelineEvent = {
      type:
        | 'project_created'
        | 'submission'
        | 'resubmission'
        | 'project_updated'
        | 'admin_review'
        | 'admin_update';
      timestamp: Date;
      actor: {
        userId: number;
        firstName: string | null;
        lastName: string | null;
        email: string;
      } | null;
      details: Record<string, any>;
    };

    const events: TimelineEvent[] = [];

    // 1. Project creation
    events.push({
      type: 'project_created',
      timestamp: project.createdAt,
      actor: project.user,
      details: {
        projectTitle: project.projectTitle,
        projectType: project.projectType,
      },
    });

    // Resolve all admin IDs from audit logs + reviewedBy fields upfront
    const allAuditLogs = project.submissions.flatMap((s) => s.auditLogs);
    const adminIds = new Set(allAuditLogs.map((l) => l.adminId));
    for (const sub of project.submissions) {
      if (sub.reviewedBy) {
        const parsed = parseInt(sub.reviewedBy);
        if (!isNaN(parsed)) adminIds.add(parsed);
      }
    }
    const adminIdArray = [...adminIds];
    const admins =
      adminIdArray.length > 0
        ? await this.prisma.user.findMany({
            where: { userId: { in: adminIdArray } },
            select: {
              userId: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          })
        : [];
    const adminMap = new Map(admins.map((a) => [a.userId, a]));

    // 2. Submissions & 3. User project detail changes (diff between submissions)
    for (let i = 0; i < project.submissions.length; i++) {
      const submission = project.submissions[i];
      const isFirst = i === 0;

      events.push({
        type: isFirst ? 'submission' : 'resubmission',
        timestamp: submission.createdAt,
        actor: project.user,
        details: {
          submissionId: submission.submissionId,
          playableUrl: submission.playableUrl,
          repoUrl: submission.repoUrl,
          screenshotUrl: submission.screenshotUrl,
          description: submission.description,
          hackatimeHours: submission.hackatimeHours,
        },
      });

      // Detect changes between this submission and the previous one
      if (!isFirst) {
        const prev = project.submissions[i - 1];
        const changedFields: Record<string, { from: any; to: any }> = {};
        for (const field of [
          'playableUrl',
          'repoUrl',
          'screenshotUrl',
          'description',
        ] as const) {
          if (submission[field] !== prev[field]) {
            changedFields[field] = { from: prev[field], to: submission[field] };
          }
        }
        if (Object.keys(changedFields).length > 0) {
          events.push({
            type: 'project_updated',
            timestamp: submission.createdAt,
            actor: project.user,
            details: {
              submissionId: submission.submissionId,
              changedFields,
            },
          });
        }
      }

      // 4. Admin audit log entries for this submission
      for (const log of submission.auditLogs) {
        events.push({
          type: log.action === 'review' ? 'admin_review' : 'admin_update',
          timestamp: log.createdAt,
          actor: adminMap.get(log.adminId) || null,
          details: {
            submissionId: submission.submissionId,
            auditLogId: log.id,
            action: log.action,
            newStatus: log.newStatus,
            approvedHours: log.approvedHours,
            changes: log.changes,
          },
        });
      }

      // Fallback: if submission was reviewed but has no audit log review entries,
      // synthesize one from the submission's own reviewedBy/reviewedAt fields
      const hasAuditReview = submission.auditLogs.some(
        (l) => l.action === 'review',
      );
      if (!hasAuditReview && submission.reviewedBy && submission.reviewedAt) {
        const reviewerAdminId = parseInt(submission.reviewedBy);
        events.push({
          type: 'admin_review',
          timestamp: submission.reviewedAt,
          actor: !isNaN(reviewerAdminId)
            ? adminMap.get(reviewerAdminId) || null
            : null,
          details: {
            submissionId: submission.submissionId,
            newStatus: submission.approvalStatus,
            approvedHours: submission.approvedHours,
            legacy: true,
          },
        });
      }
    }

    // Sort all events chronologically
    events.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return {
      projectId: project.projectId,
      projectTitle: project.projectTitle,
      user: project.user,
      timeline: events,
    };
  }

  private readonly HACKATIME_BASE_URL = 'https://hackatime.hackclub.com';

  private async fetchHackatimeProjectNames(
    slackId: string,
    startDateOverride?: Date | null,
  ): Promise<Set<string>> {
    const startDate = (
      startDateOverride ??
      new Date(process.env.HACKATIME_CUTOFF_DATE || '2026-10-01T00:00:00Z')
    )
      .toISOString()
      .split('T')[0];

    try {
      const response = await fetch(
        `${this.HACKATIME_BASE_URL}/api/v1/users/${slackId}/stats?features=projects&start_date=${startDate}`,
      );

      if (!response.ok) return new Set();

      const data = await response.json();
      const names = new Set<string>();

      const projects = data?.data?.projects;
      if (Array.isArray(projects)) {
        for (const p of projects) {
          if (typeof p?.name === 'string') names.add(p.name);
        }
      }

      return names;
    } catch {
      return new Set();
    }
  }

  async importCsv(fileBuffer: Buffer) {
    const csvString = fileBuffer.toString('utf-8');
    const parsed = Papa.parse<Record<string, string>>(csvString, {
      header: true,
      skipEmptyLines: true,
    });

    if (parsed.errors.length > 0 && parsed.data.length === 0) {
      throw new BadRequestException(
        `CSV parsing failed: ${parsed.errors[0].message}`,
      );
    }

    const results = {
      total: parsed.data.length,
      usersCreated: 0,
      projectsCreated: 0,
      skipped: 0,
      skippedDetails: [] as { row: number; email: string; reason: string }[],
      errors: [] as { row: number; email: string; message: string }[],
    };

    for (let i = 0; i < parsed.data.length; i++) {
      const row = parsed.data[i];
      const rowNum = i + 2; // 1-indexed + header row
      const email = row['Email']?.trim();
      const codeUrl = row['Code URL']?.trim();
      const description = row['Description']?.trim();
      const hackatimeProjectName = row['hackatime_project_name']?.trim();
      const firstName = row['First Name']?.trim() || 'Imported';
      const lastName = row['Last Name']?.trim() || 'User';
      const slackId = row['Slack ID']?.trim();
      const startDateRaw = row['Hackatime Start Date']?.trim();

      if (!email) {
        results.errors.push({
          row: rowNum,
          email: '',
          message: 'Missing email',
        });
        continue;
      }

      let hackatimeStartDate: Date | null = null;
      if (startDateRaw) {
        const parsedDate = new Date(startDateRaw);
        if (isNaN(parsedDate.getTime())) {
          results.errors.push({
            row: rowNum,
            email,
            message: `Invalid Hackatime Start Date: "${startDateRaw}"`,
          });
          continue;
        }
        hackatimeStartDate = parsedDate;
      }

      try {
        // 1. Resolve or create user
        let user = await this.prisma.user.findUnique({
          where: { email },
          include: {
            projects: {
              select: {
                repoUrl: true,
                nowHackatimeProjects: true,
                playableUrl: true,
              },
            },
          },
        });

        let userCreated = false;
        if (!user) {
          user = await this.prisma.user.create({
            data: {
              hcaId: `import-${email}`,
              email,
              firstName,
              lastName,
              slackUserId: slackId || null,
              hackatimeStartDate,
            },
            include: {
              projects: {
                select: {
                  repoUrl: true,
                  nowHackatimeProjects: true,
                  playableUrl: true,
                },
              },
            },
          });
          userCreated = true;
          results.usersCreated++;
        } else if (hackatimeStartDate) {
          await this.prisma.user.update({
            where: { userId: user.userId },
            data: { hackatimeStartDate },
          });
          user.hackatimeStartDate = hackatimeStartDate;
        }

        // 2. Parse and verify hackatime project names
        let hackatimeProjects: string[] = [];
        if (hackatimeProjectName) {
          const rawNames = hackatimeProjectName
            .split(', ')
            .map((n) => n.trim())
            .filter(Boolean);

          if (slackId) {
            const validNames = await this.fetchHackatimeProjectNames(
              slackId,
              user.hackatimeStartDate,
            );
            if (validNames.size > 0) {
              hackatimeProjects = rawNames.filter((n) => validNames.has(n));
            } else {
              // API unreachable or no projects — use raw names as fallback
              hackatimeProjects = rawNames;
            }
          } else {
            hackatimeProjects = rawNames;
          }
        }

        // 3. Overlap detection
        const existingProjects = user.projects;
        let hasOverlap = false;
        let overlapReason = '';

        for (const existing of existingProjects) {
          // Check repoUrl overlap
          if (codeUrl && existing.repoUrl && existing.repoUrl === codeUrl) {
            hasOverlap = true;
            overlapReason = `Matching repo URL: ${codeUrl}`;
            break;
          }

          // Check hackatime project overlap
          if (
            hackatimeProjects.length > 0 &&
            existing.nowHackatimeProjects?.length
          ) {
            const existingSet = new Set(existing.nowHackatimeProjects);
            const overlap = hackatimeProjects.filter((n) =>
              existingSet.has(n),
            );
            if (overlap.length > 0) {
              hasOverlap = true;
              overlapReason = `Matching hackatime project(s): ${overlap.join(', ')}`;
              break;
            }
          }
        }

        if (hasOverlap) {
          results.skipped++;
          results.skippedDetails.push({
            row: rowNum,
            email,
            reason: overlapReason,
          });
          continue;
        }

        // 4. Derive project title
        let projectTitle = '';
        if (hackatimeProjects.length > 0) {
          projectTitle = hackatimeProjects[0];
        } else if (codeUrl) {
          // Extract repo name from GitHub URL
          const match = codeUrl.match(
            /github\.com\/[^/]+\/([^/?#]+)/,
          );
          projectTitle = match ? match[1] : 'Imported Project';
        } else {
          projectTitle = 'Imported Project';
        }
        projectTitle = projectTitle.substring(0, 30);

        // 5. Create project
        await this.prisma.project.create({
          data: {
            userId: user.userId,
            projectTitle,
            projectType: 'web_playable',
            description: description
              ? description.substring(0, 500)
              : null,
            repoUrl: codeUrl || null,
            nowHackatimeProjects: hackatimeProjects,
          },
        });

        results.projectsCreated++;
      } catch (error) {
        results.errors.push({
          row: rowNum,
          email,
          message:
            error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return results;
  }

  async exportCsv(): Promise<string> {
    const users = await this.prisma.user.findMany({
      select: {
        userId: true,
        email: true,
        firstName: true,
        lastName: true,
        slackUserId: true,
        createdAt: true,
        projects: {
          where: { deletedAt: null },
          select: { createdAt: true, nowHackatimeProjects: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    // Get first submission per user via a single query
    const firstSubmissions = await this.prisma.$queryRaw<
      { user_id: number; first_submission_at: Date }[]
    >`
      SELECT p.user_id, MIN(s.created_at) AS first_submission_at
      FROM submissions s
      JOIN projects p ON p.project_id = s.project_id
      WHERE p.deleted_at IS NULL
      GROUP BY p.user_id
    `;
    const submissionMap = new Map(
      firstSubmissions.map((r) => [r.user_id, r.first_submission_at]),
    );

    // Get hackatime link time from OTPs (usedAt as proxy)
    const hackatimeLinks = await this.prisma.hackatimeLinkOtp.findMany({
      where: { usedAt: { not: null } },
      select: { userId: true, usedAt: true },
      orderBy: { usedAt: 'asc' },
      distinct: ['userId'],
    });
    const hackatimeLinkMap = new Map(
      hackatimeLinks.map((r) => [r.userId, r.usedAt]),
    );

    // Per-user hour buckets — same definitions as
    // MetricsService.computeReviewHours so totals reconcile with the dashboard,
    // except approvedHours, which the dashboard reads from Airtable:
    //   approvedHours      — approved_hours from the latest approved submission
    //                        per fraud-passed project.
    //   hoursInReview      — now_hackatime_hours for projects whose latest
    //                        submission is still pending review.
    //   unsubmittedHours   — now_hackatime_hours for projects that have never
    //                        been submitted for review.
    //   submittedHours     — now_hackatime_hours for projects with ≥1 submission
    //                        of any status (overlaps with approved/in-review by
    //                        design — assumes the user keeps iterating).
    //   trackedHours       — sum of every project's now_hackatime_hours.
    const [
      approvedHoursRows,
      hoursInReviewRows,
      unsubmittedHoursRows,
      submittedHoursRows,
      trackedHoursRows,
    ] = await Promise.all([
      this.prisma.$queryRaw<{ user_id: number; hours: number }[]>`
        SELECT p.user_id, COALESCE(SUM(s.approved_hours), 0) AS hours
        FROM submissions s
        JOIN projects p ON p.project_id = s.project_id
        WHERE s.approval_status = 'approved'
          AND p.joe_fraud_passed = true
          AND p.deleted_at IS NULL
          AND s.created_at = (
            SELECT MAX(s2.created_at) FROM submissions s2
            WHERE s2.project_id = p.project_id
              AND s2.approval_status = 'approved'
          )
        GROUP BY p.user_id
      `,
      this.prisma.$queryRaw<{ user_id: number; hours: number }[]>`
        SELECT p.user_id, COALESCE(SUM(p.now_hackatime_hours), 0) AS hours
        FROM projects p
        WHERE p.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM submissions s
            WHERE s.project_id = p.project_id
              AND s.approval_status = 'pending'
              AND s.review_passed IS NULL
              AND s.created_at = (
                SELECT MAX(s2.created_at) FROM submissions s2
                WHERE s2.project_id = p.project_id
              )
          )
        GROUP BY p.user_id
      `,
      this.prisma.$queryRaw<{ user_id: number; hours: number }[]>`
        SELECT p.user_id, COALESCE(SUM(p.now_hackatime_hours), 0) AS hours
        FROM projects p
        WHERE p.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM submissions s WHERE s.project_id = p.project_id
          )
        GROUP BY p.user_id
      `,
      this.prisma.$queryRaw<{ user_id: number; hours: number }[]>`
        SELECT p.user_id, COALESCE(SUM(p.now_hackatime_hours), 0) AS hours
        FROM projects p
        WHERE p.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM submissions s WHERE s.project_id = p.project_id
          )
        GROUP BY p.user_id
      `,
      this.prisma.$queryRaw<{ user_id: number; hours: number }[]>`
        SELECT user_id, COALESCE(SUM(now_hackatime_hours), 0) AS hours
        FROM projects
        WHERE deleted_at IS NULL
        GROUP BY user_id
      `,
    ]);
    const approvedHoursMap = new Map(
      approvedHoursRows.map((r) => [r.user_id, Number(r.hours)]),
    );
    const hoursInReviewMap = new Map(
      hoursInReviewRows.map((r) => [r.user_id, Number(r.hours)]),
    );
    const unsubmittedHoursMap = new Map(
      unsubmittedHoursRows.map((r) => [r.user_id, Number(r.hours)]),
    );
    const submittedHoursMap = new Map(
      submittedHoursRows.map((r) => [r.user_id, Number(r.hours)]),
    );
    const trackedHoursMap = new Map(
      trackedHoursRows.map((r) => [r.user_id, Number(r.hours)]),
    );

    const slackIds = users
      .map((u) => u.slackUserId)
      .filter((id): id is string => !!id);
    const displayNames = await this.slackService.getDisplayNames(slackIds);

    const rows = users.map((user) => ({
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      slackId: user.slackUserId ?? '',
      displayName: (user.slackUserId && displayNames.get(user.slackUserId)) || '',
      signedUpAt: user.createdAt.toISOString(),
      hackatimeLinkedAt: hackatimeLinkMap.get(user.userId)?.toISOString() ?? '',
      hackatimeProjectLink: user.projects.filter(
        (p) => !p.nowHackatimeProjects?.length,
      ).length,
      firstProjectAt:
        user.projects[0]?.createdAt?.toISOString() ?? '',
      firstSubmissionAt:
        submissionMap.get(user.userId)?.toISOString() ?? '',
      approvedHours: approvedHoursMap.get(user.userId) ?? 0,
      hoursInReview: hoursInReviewMap.get(user.userId) ?? 0,
      unsubmittedHours: unsubmittedHoursMap.get(user.userId) ?? 0,
      submittedHours: submittedHoursMap.get(user.userId) ?? 0,
      trackedHours: trackedHoursMap.get(user.userId) ?? 0,
    }));

    return Papa.unparse(rows);
  }

  /**
   * Admin fraud queue: every project that's been (or could have been) submitted
   * to Joe, grouped by whether fraud review is still pending. Wait times are
   * computed against the latest submission so resubmissions reset the clock.
   */
  async getFraudQueue() {
    const projects = await this.prisma.project.findMany({
      where: {
        // Only projects that have at least one submission — pre-submission drafts
        // never enter the fraud queue. Soft-deleted projects also drop out so the
        // queue doesn't churn on rows the user has already torn down.
        deletedAt: null,
        submissions: { some: {} },
      },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
            slackUserId: true,
            isFraud: true,
            isSus: true,
          },
        },
        submissions: {
          orderBy: { createdAt: 'desc' },
          select: { submissionId: true, createdAt: true, approvalStatus: true },
        },
      },
    });

    // For "Not submitted" projects (no joeProjectId, no decision yet), pull the
    // most recent fraud_enqueue_failed audit entry for the latest submission so
    // we can surface why Joe didn't accept it.
    const notSubmittedSubmissionIds = projects
      .filter((p) => p.joeProjectId === null && p.joeFraudPassed === null)
      .map((p) => p.submissions[0]?.submissionId)
      .filter((id): id is number => typeof id === 'number');

    const failureLogs = notSubmittedSubmissionIds.length
      ? await this.prisma.submissionAuditLog.findMany({
          where: {
            submissionId: { in: notSubmittedSubmissionIds },
            action: 'fraud_enqueue_failed',
          },
          orderBy: { createdAt: 'desc' },
          select: { submissionId: true, changes: true, createdAt: true },
        })
      : [];

    const failureBySubmission = new Map<number, string>();
    for (const log of failureLogs) {
      if (failureBySubmission.has(log.submissionId)) continue;
      const error = (log.changes as { error?: unknown } | null)?.error;
      if (typeof error === 'string' && error.length > 0) {
        failureBySubmission.set(log.submissionId, error);
      }
    }

    const now = Date.now();
    const shaped = projects.map((p) => {
      const latest = p.submissions[0] ?? null;
      const submissionStart = latest
        ? latest.createdAt.getTime()
        : p.createdAt.getTime();

      let fraudQueueWaitMs: number | null = null;
      if (p.joeFraudPassed === null) {
        fraudQueueWaitMs = now - submissionStart;
      } else if (p.joeFraudReviewedAt) {
        fraudQueueWaitMs = Math.max(
          0,
          p.joeFraudReviewedAt.getTime() - submissionStart,
        );
      }

      return {
        projectId: p.projectId,
        projectTitle: p.projectTitle,
        projectType: p.projectType,
        repoUrl: p.repoUrl,
        playableUrl: p.playableUrl,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        latestSubmissionCreatedAt: latest?.createdAt ?? null,
        submissionCount: p.submissions.length,
        latestSubmissionStatus: latest?.approvalStatus ?? null,
        joeProjectId: p.joeProjectId,
        joeFraudPassed: p.joeFraudPassed,
        joeFraudReviewedAt: p.joeFraudReviewedAt,
        joeReviewResult: p.joeReviewResult,
        joeTrustScore: p.joeTrustScore,
        joeJustification: p.joeJustification,
        joeOutcomeStatus: p.joeOutcomeStatus,
        joeOutcomeReason: p.joeOutcomeReason,
        joeOutcomeRecordedAt: p.joeOutcomeRecordedAt,
        fraudQueueWaitMs,
        overallWaitMs: now - p.createdAt.getTime(),
        notSubmittedReason:
          p.joeProjectId === null && p.joeFraudPassed === null && latest
            ? (failureBySubmission.get(latest.submissionId) ?? null)
            : null,
        user: p.user,
      };
    });

    const inQueue = shaped
      .filter((p) => p.joeFraudPassed === null)
      .sort((a, b) => (b.fraudQueueWaitMs ?? 0) - (a.fraudQueueWaitMs ?? 0));
    const notInQueue = shaped
      .filter((p) => p.joeFraudPassed !== null)
      .sort((a, b) => {
        const aT = a.joeFraudReviewedAt?.getTime() ?? 0;
        const bT = b.joeFraudReviewedAt?.getTime() ?? 0;
        return bT - aT;
      });

    const passedCount = shaped.filter((p) => p.joeFraudPassed === true).length;
    const failedCount = shaped.filter((p) => p.joeFraudPassed === false).length;
    const notSubmittedCount = shaped.filter(
      (p) => p.joeProjectId === null && p.joeFraudPassed === null,
    ).length;

    const resolvedWaits = shaped
      .filter((p) => p.joeFraudPassed !== null && p.fraudQueueWaitMs !== null)
      .map((p) => p.fraudQueueWaitMs as number);
    const avgResolvedFraudWaitMs = resolvedWaits.length
      ? resolvedWaits.reduce((s, n) => s + n, 0) / resolvedWaits.length
      : null;
    const medianResolvedFraudWaitMs = (() => {
      if (!resolvedWaits.length) return null;
      const sorted = [...resolvedWaits].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
    })();

    const longestPendingFraudWaitMs = inQueue.length
      ? (inQueue[0].fraudQueueWaitMs ?? null)
      : null;

    return {
      stats: {
        enabled: this.fraudReviewService.isEnabled(),
        totalProjects: shaped.length,
        pendingCount: inQueue.length,
        passedCount,
        failedCount,
        notSubmittedCount,
        avgResolvedFraudWaitMs,
        medianResolvedFraudWaitMs,
        longestPendingFraudWaitMs,
      },
      inQueue,
      notInQueue,
    };
  }

  async getTransactionLedger(filters: {
    kind?: 'ShopItem' | 'AdminAdjustment';
    userId?: number;
    fulfilled?: boolean;
    refunded?: boolean;
    limit?: number;
  }) {
    const where: any = {};
    if (filters.kind) where.kind = filters.kind;
    if (filters.userId) where.userId = filters.userId;
    if (filters.fulfilled !== undefined) where.isFulfilled = filters.fulfilled;
    if (filters.refunded !== undefined) {
      where.refundedAt = filters.refunded ? { not: null } : null;
    }

    const entries = await this.prisma.transaction.findMany({
      where,
      include: {
        user: {
          select: {
            userId: true,
            email: true,
            firstName: true,
            lastName: true,
            addressFirstName: true,
            addressLastName: true,
            slackUserId: true,
            slackUsername: true,
          },
        },
        item: { select: { itemId: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      // No default cap — the admin ledger must show every transaction. An
      // explicit limit is still honored for callers that want a slice.
      ...(filters.limit ? { take: filters.limit } : {}),
    });

    // Current spendable balance per user appearing in the ledger, so the UI
    // can flag users who have gone negative (e.g. hours revoked after they
    // spent them). Mirrors BalanceService.getUserBalance, batched into two
    // aggregates instead of one pair per user.
    const userIds = [...new Set(entries.map((e) => e.userId))];
    const [earnedRows, spentRows] = await Promise.all([
      this.prisma.project.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds }, deletedAt: null },
        _sum: { approvedHours: true },
      }),
      this.prisma.transaction.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds }, refundedAt: null },
        _sum: { cost: true },
      }),
    ]);
    const earnedById = new Map(
      earnedRows.map((r) => [r.userId, r._sum.approvedHours ?? 0]),
    );
    const spentById = new Map(
      spentRows.map((r) => [r.userId, r._sum.cost ?? 0]),
    );
    const balanceOf = (userId: number) =>
      Math.round(
        ((earnedById.get(userId) ?? 0) - (spentById.get(userId) ?? 0)) * 10,
      ) / 10;

    const allTotals = await this.prisma.transaction.groupBy({
      by: ['kind'],
      _count: { _all: true },
      _sum: { cost: true },
    });

    const summary = {
      totalCount: 0,
      totalSpent: 0,
      shopCount: 0,
      adminAdjustmentCount: 0,
    };
    for (const row of allTotals) {
      const count = row._count._all;
      const spent = row._sum.cost ?? 0;
      summary.totalCount += count;
      summary.totalSpent += spent;
      if (row.kind === 'ShopItem') summary.shopCount = count;
      else if (row.kind === 'AdminAdjustment') summary.adminAdjustmentCount = count;
    }
    summary.totalSpent = Math.round(summary.totalSpent * 10) / 10;

    return {
      entries: entries.map((e) => ({
        ...e,
        user: { ...e.user, balance: balanceOf(e.userId) },
      })),
      summary,
    };
  }

  async getTransactionDetail(transactionId: number) {
    const txn = await this.prisma.transaction.findUnique({
      where: { transactionId },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
            addressFirstName: true,
            addressLastName: true,
            slackUserId: true,
            slackUsername: true,
            phoneNumber: true,
            phoneNumberVerified: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            state: true,
            zipCode: true,
            country: true,
          },
        },
        item: {
          select: {
            itemId: true,
            name: true,
            description: true,
            imageUrl: true,
            cost: true,
            shop: { select: { shopId: true, slug: true } },
          },
        },
        variant: { select: { variantId: true, name: true, cost: true } },
      },
    });

    if (!txn) {
      throw new NotFoundException('Transaction not found');
    }

    // Current balance (so the UI can flag negative users) and the user's full
    // admin-adjustment history, so the transaction view shows how their
    // balance has been manually changed over time.
    const [{ balance }, adjustments] = await Promise.all([
      this.balanceService.getUserBalance(txn.userId),
      this.prisma.transaction.findMany({
        where: { userId: txn.userId, kind: 'AdminAdjustment' },
        orderBy: { createdAt: 'desc' },
        select: {
          transactionId: true,
          cost: true,
          itemDescription: true,
          createdAt: true,
          refundedAt: true,
        },
      }),
    ]);

    return {
      ...txn,
      user: { ...txn.user, balance },
      adjustments,
    };
  }

  // CSV export of the ledger with full user identity (address + phone) for
  // fulfilment workflows. Mirrors getTransactionLedger's filters plus the
  // client-side search box, so "export what I'm looking at" holds server-side.
  async exportTransactionLedgerCsv(filters: {
    kind?: 'ShopItem' | 'AdminAdjustment';
    fulfilled?: boolean;
    refunded?: boolean;
    q?: string;
  }): Promise<string> {
    const where: any = {};
    if (filters.kind) where.kind = filters.kind;
    if (filters.fulfilled !== undefined)
      where.isFulfilled = filters.fulfilled;
    if (filters.refunded !== undefined) {
      where.refundedAt = filters.refunded ? { not: null } : null;
    }
    const q = (filters.q ?? '').trim();
    if (q) {
      // Same broad match the transactions page does client-side: user
      // identity, item side, or the transaction id itself.
      const id = /^\d+$/.test(q) ? parseInt(q, 10) : NaN;
      where.OR = [
        ...(Number.isFinite(id) ? [{ transactionId: id }] : []),
        {
          user: {
            OR: [
              { email: { contains: q, mode: 'insensitive' } },
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { slackUserId: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
        { itemDescription: { contains: q, mode: 'insensitive' } },
        { item: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const rows = await this.prisma.transaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            email: true,
            addressFirstName: true,
            addressLastName: true,
            slackUserId: true,
            phoneNumber: true,
            phoneNumberVerified: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            state: true,
            zipCode: true,
            country: true,
          },
        },
        item: { select: { itemId: true, name: true } },
      },
    });

    const escape = (value: unknown): string => {
      const s =
        value === null || value === undefined
          ? ''
          : typeof value === 'boolean'
            ? value
              ? 'true'
              : 'false'
            : String(value);
      // CSV formula-injection guard: Excel/Sheets execute cells that start
      // with =, +, -, @ or tab as formulas. Phone numbers legitimately start
      // with "+", so this is not hypothetical here — prefix with a single
      // quote so they render as text.
      const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return /[",\r\n]/.test(guarded)
        ? `"${guarded.replace(/"/g, '""')}"`
        : guarded;
    };

    const header = [
      'transaction_id',
      'created_at',
      'kind',
      'status',
      'cost_hours',
      'item_description',
      'item_name',
      'user_id',
      'first_name',
      'last_name',
      'email',
      'slack_user_id',
      'phone_number',
      'phone_verified',
      'address_line_1',
      'address_line_2',
      'city',
      'state',
      'zip_code',
      'country',
      'ship_first_name',
      'ship_last_name',
      'order_notes',
    ];

    const lines = [header.join(',')];
    for (const t of rows) {
      const status = t.refundedAt
        ? 'refunded'
        : t.isFulfilled
          ? 'fulfilled'
          : 'pending';
      lines.push(
        [
          t.transactionId,
          t.createdAt.toISOString(),
          t.kind,
          status,
          t.cost,
          t.itemDescription,
          t.item?.name ?? '',
          t.user.userId,
          t.user.firstName,
          t.user.lastName,
          t.user.email,
          t.user.slackUserId ?? '',
          t.user.phoneNumber ?? '',
          t.user.phoneNumberVerified ?? '',
          t.user.addressLine1 ?? '',
          t.user.addressLine2 ?? '',
          t.user.city ?? '',
          t.user.state ?? '',
          t.user.zipCode ?? '',
          t.user.country ?? '',
          // The recipient name on the user's primary HCA address; falls back
          // to the account name until the user logs in again to sync it.
          ...(t.user.addressFirstName !== null
            ? [t.user.addressFirstName, t.user.addressLastName]
            : [t.user.firstName, t.user.lastName]),
          t.orderNotes,
        ]
          .map(escape)
          .join(','),
      );
    }

    return lines.join('\r\n') + '\r\n';
  }

  // Superadmin-only manual balance adjustment. Positive hours credit the user
  // (stored as negative cost so balance = approvedHours - sumCost increases);
  // negative hours deduct. Recorded as a TransactionKind.AdminAdjustment row so
  // it shows up in the ledger and can be refunded like any other transaction.
  async adjustUserHours(
    targetUserId: number,
    dto: { hours: number; reason: string },
    requestingUserId: number,
  ) {
    const hours = Math.round(dto.hours * 10) / 10;
    if (!Number.isFinite(hours) || hours === 0) {
      throw new BadRequestException('hours must be a non-zero number');
    }

    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('reason is required');
    }

    const user = await this.prisma.user.findUnique({
      where: { userId: targetUserId },
      select: { userId: true, email: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const description = `Admin adjustment by user #${requestingUserId}: ${reason}`;

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM users WHERE user_id = ${targetUserId} FOR UPDATE`;

      const txn = await tx.transaction.create({
        data: {
          userId: targetUserId,
          kind: 'AdminAdjustment',
          cost: -hours,
          itemDescription: description,
          isFulfilled: true,
          fulfilledAt: new Date(),
        },
      });

      const { balance } = await this.balanceService.getUserBalance(
        targetUserId,
        tx,
      );

      return { txn, balance };
    });

    console.log(
      `[AdminAdjustment] user_id=${targetUserId} email=${user.email} hours=${hours} reason="${reason}" by_admin=${requestingUserId} new_balance=${result.balance}`,
    );

    void this.airtableService
      .syncTransaction(result.txn.transactionId)
      .catch((err) =>
        console.error('[AdminAdjustment] Airtable txn sync failed:', err),
      );

    return {
      transactionId: result.txn.transactionId,
      userId: targetUserId,
      hours,
      reason,
      newBalance: result.balance,
      createdAt: result.txn.createdAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Secondary fraud review (perm-reject)
  //
  // Joe's "silent reject" path leaves the user looking at a permanent "pending"
  // — a deliberate cloak so fraud actors don't learn they've been caught. The
  // downside is good-faith users stranded with no answer. This queue lets an
  // admin convert a silent reject into a *permanent* reject: the rejection
  // reason is surfaced to the user, the project can no longer be resubmitted or
  // edited, and we send the normal denial email + Slack DM.
  // ---------------------------------------------------------------------------

  private static FRAUD_REVIEW_PROJECT_SELECT = {
    projectId: true,
    projectTitle: true,
    projectType: true,
    description: true,
    repoUrl: true,
    playableUrl: true,
    screenshotUrl: true,
    nowHackatimeHours: true,
    nowHackatimeProjects: true,
    createdAt: true,
    updatedAt: true,
    joeFraudReviewedAt: true,
    joeReviewResult: true,
    joeTrustScore: true,
    joeJustification: true,
    joeOutcomeStatus: true,
    joeOutcomeReason: true,
    permReject: true,
    user: {
      select: {
        userId: true,
        firstName: true,
        lastName: true,
        email: true,
        slackUserId: true,
        isFraud: true,
        isSus: true,
      },
    },
    submissions: {
      orderBy: { createdAt: 'desc' as const },
      select: {
        submissionId: true,
        createdAt: true,
        // hoursJustification is the user-visible perm-reject reason.
        hoursJustification: true,
      },
    },
  } as const;

  private shapeFraudReviewProject(
    p: any,
  ): {
    projectId: number;
    projectTitle: string;
    projectType: string;
    description: string | null;
    repoUrl: string | null;
    playableUrl: string | null;
    screenshotUrl: string | null;
    nowHackatimeHours: number | null;
    nowHackatimeProjects: string[];
    createdAt: Date;
    updatedAt: Date;
    latestSubmissionCreatedAt: Date | null;
    submissionCount: number;
    joeFraudReviewedAt: Date | null;
    joeReviewResult: string | null;
    joeTrustScore: number | null;
    joeJustification: string | null;
    joeOutcomeStatus: string | null;
    joeOutcomeReason: string | null;
    permReject: boolean;
    // The reason shown to the user. Pulled from the latest submission's
    // hoursJustification so we reuse the existing reviewer-feedback path.
    permRejectReason: string | null;
    user: {
      userId: number;
      firstName: string | null;
      lastName: string | null;
      email: string;
      slackUserId: string | null;
      isFraud: boolean;
      isSus: boolean;
    };
  } {
    const latest = p.submissions[0] ?? null;
    return {
      projectId: p.projectId,
      projectTitle: p.projectTitle,
      projectType: p.projectType,
      description: p.description,
      repoUrl: p.repoUrl,
      playableUrl: p.playableUrl,
      screenshotUrl: p.screenshotUrl,
      nowHackatimeHours: p.nowHackatimeHours,
      nowHackatimeProjects: p.nowHackatimeProjects ?? [],
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      latestSubmissionCreatedAt: latest?.createdAt ?? null,
      submissionCount: p.submissions.length,
      joeFraudReviewedAt: p.joeFraudReviewedAt,
      joeReviewResult: p.joeReviewResult,
      joeTrustScore: p.joeTrustScore,
      joeJustification: p.joeJustification,
      joeOutcomeStatus: p.joeOutcomeStatus,
      joeOutcomeReason: p.joeOutcomeReason,
      permReject: p.permReject,
      permRejectReason: latest?.hoursJustification ?? null,
      user: p.user,
    };
  }

  async getFraudReviewQueue() {
    const projects = await this.prisma.project.findMany({
      where: {
        deletedAt: null,
        // Only projects Joe explicitly auto-rejected are candidates for
        // permanent rejection by a human.
        joeFraudPassed: false,
      },
      select: AdminService.FRAUD_REVIEW_PROJECT_SELECT,
    });

    const shaped = projects.map((p) => this.shapeFraudReviewProject(p));

    const pendingPermReject = shaped
      .filter((p) => !p.permReject)
      .sort((a, b) => {
        const aT = a.joeFraudReviewedAt?.getTime() ?? 0;
        const bT = b.joeFraudReviewedAt?.getTime() ?? 0;
        return bT - aT;
      });

    const permRejected = shaped
      .filter((p) => p.permReject)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    return { pendingPermReject, permRejected };
  }

  /**
   * Flat list of every submitted, non-deleted project for the admin
   * fraud-review gallery. Shaped like the reviewer queue (type/hours)
   * so the UI can reuse the same filters, plus `joeProjectId` for deep-linking
   * to Joe and the latest submission's status for the reviewed/unreviewed
   * filter. Returns reviewed and unreviewed projects alike.
   */
  async getFraudReviewGallery() {
    const projects = await this.prisma.project.findMany({
      where: { deletedAt: null, submissions: { some: {} } },
      select: {
        projectId: true,
        projectTitle: true,
        projectType: true,
        joeProjectId: true,
        joeFraudPassed: true,
        nowHackatimeHours: true,
        createdAt: true,
        user: {
          select: {
            userId: true,
            firstName: true,
            lastName: true,
            slackUserId: true,
          },
        },
        submissions: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: { approvalStatus: true, reviewPassed: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return projects.map((p) => {
      const latest = p.submissions[0] ?? null;
      const approvalStatus = latest?.approvalStatus ?? null;
      // The reviewer's gate, independent of fraud reconciliation — a reviewer
      // can approve before Joe has returned a verdict, and the gallery filters
      // on that decision rather than the finalized two-gate approvalStatus.
      // reviewPassed is null on rows finalized before the two-gate flow (and
      // on fraud-only silent rejections), so fall back to the terminal status.
      const reviewerVerdict =
        latest === null
          ? null
          : latest.reviewPassed === true
            ? 'approved'
            : latest.reviewPassed === false
              ? 'rejected'
              : latest.approvalStatus === 'pending'
                ? null
                : latest.approvalStatus;
      return {
        projectId: p.projectId,
        projectTitle: p.projectTitle,
        projectType: p.projectType,
        joeProjectId: p.joeProjectId,
        joeFraudPassed: p.joeFraudPassed,
        nowHackatimeHours: p.nowHackatimeHours,
        createdAt: p.createdAt,
        latestSubmissionCreatedAt: latest?.createdAt ?? null,
        approvalStatus,
        reviewerVerdict,
        reviewed: reviewerVerdict !== null,
        user: {
          userId: p.user.userId,
          firstName: p.user.firstName,
          lastName: p.user.lastName,
          slackUserId: p.user.slackUserId,
        },
      };
    });
  }

  async permRejectProject(
    projectId: number,
    adminUserId: number,
    dto: { reason: string; internalNote?: string; sendEmail?: boolean },
  ) {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('reason is required');
    }
    const internalNote = dto.internalNote?.trim() ?? '';

    const project = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        projectId: true,
        deletedAt: true,
        permReject: true,
        submissions: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: { submissionId: true },
        },
      },
    });
    if (!project || project.deletedAt) {
      throw new NotFoundException('Project not found');
    }
    if (project.permReject) {
      throw new BadRequestException(
        'Project is already permanently rejected. Clear the flag on the admin project edit page first.',
      );
    }
    const latestSubmission = project.submissions[0];
    if (!latestSubmission) {
      throw new BadRequestException(
        'Project has no submission yet — nothing to reject permanently.',
      );
    }

    // Reason lives on the latest submission's hoursJustification — the same
    // channel users already read for reviewer feedback. Internal note goes
    // on project.adminComment. Audit log captures who/when.
    await this.prisma.$transaction([
      this.prisma.project.update({
        where: { projectId },
        data: {
          permReject: true,
          ...(internalNote ? { adminComment: internalNote } : {}),
        },
      }),
      this.prisma.submission.update({
        where: { submissionId: latestSubmission.submissionId },
        data: { hoursJustification: reason },
      }),
      this.prisma.submissionAuditLog.create({
        data: {
          submissionId: latestSubmission.submissionId,
          adminId: adminUserId,
          action: AUDIT_ACTIONS.permReject,
          changes: {
            reason,
            ...(internalNote ? { internalNote } : {}),
          } as any,
        },
      }),
    ]);

    const updated = await this.prisma.project.findUniqueOrThrow({
      where: { projectId },
      select: AdminService.FRAUD_REVIEW_PROJECT_SELECT,
    });

    const sendEmail = dto.sendEmail ?? true;
    let emailSent = false;
    let slackSent = false;

    if (sendEmail) {
      try {
        const emailResult = await this.loopsService.sendSubmissionReviewEmail(
          updated.user.email,
          {
            projectTitle: updated.projectTitle,
            projectId: updated.projectId,
            approved: false,
            feedback: reason,
          },
          { idempotencyKey: `perm-reject-${updated.projectId}` },
        );
        emailSent = emailResult.success;
      } catch (e) {
        console.error('[perm-reject] Loops dispatch failed', e);
      }

      try {
        const slackResult = await this.slackService.notifySubmissionReview(
          updated.user.email,
          {
            projectTitle: updated.projectTitle,
            projectId: updated.projectId,
            approved: false,
            feedback: reason,
          },
        );
        slackSent = slackResult.success;
      } catch (e) {
        console.error('[perm-reject] Slack dispatch failed', e);
      }
    }

    return {
      success: true,
      project: this.shapeFraudReviewProject(updated),
      emailSent,
      slackSent,
    };
  }

  /**
   * Reset Joe fraud-review state on a project, clear permReject, and move the
   * latest submission into the "reviewed-with-pending-fraud" state: keep its
   * reviewPassed exactly as it was (preserves any reviewer verdict — including
   * `null` if no reviewer ever touched it), but flip approvalStatus back to
   * pending and clear silentReject so the state machine can re-finalize once
   * Joe lands a fresh verdict.
   *
   * The truth table then routes naturally:
   *   reviewPassed=null + fraud=null  → pending, shows in reviewer gallery
   *   reviewPassed=true + fraud=null  → pending, awaiting Joe (auto-finalizes)
   *   reviewPassed=false + fraud=null → state machine settles to rejected-normal
   *
   * Older submissions are history and are left untouched. The latest is only
   * mutated when it was Joe-silent-rejected (silentReject=true) — a normal
   * reviewer rejection isn't something this button should override.
   */
  async resetJoeAndRequeue(projectId: number, adminUserId: number) {
    const project = await this.prisma.project.findUnique({
      where: { projectId },
      select: {
        projectId: true,
        deletedAt: true,
        joeProjectId: true,
        joeFraudPassed: true,
        joeFraudReviewedAt: true,
        joeReviewResult: true,
        joeTrustScore: true,
        joeJustification: true,
        joeCreditedHours: true,
        joeDeflateHours: true,
        joeHackatimeRanges: true,
        joeOutcomeStatus: true,
        joeOutcomeReason: true,
        joeOutcomeRecordedAt: true,
        permReject: true,
        submissions: {
          orderBy: { createdAt: 'desc' as const },
          take: 1,
          select: {
            submissionId: true,
            silentReject: true,
            approvalStatus: true,
            reviewPassed: true,
          },
        },
      },
    });
    if (!project || project.deletedAt) {
      throw new NotFoundException('Project not found');
    }
    const latestSubmission = project.submissions[0];
    if (!latestSubmission) {
      throw new BadRequestException(
        'Project has no submission yet — nothing to requeue.',
      );
    }

    const prior = {
      joeProjectId: project.joeProjectId,
      joeFraudPassed: project.joeFraudPassed,
      joeFraudReviewedAt: project.joeFraudReviewedAt,
      joeReviewResult: project.joeReviewResult,
      joeTrustScore: project.joeTrustScore,
      joeJustification: project.joeJustification,
      joeCreditedHours: project.joeCreditedHours,
      joeDeflateHours: project.joeDeflateHours,
      joeHackatimeRanges: project.joeHackatimeRanges,
      joeOutcomeStatus: project.joeOutcomeStatus,
      joeOutcomeReason: project.joeOutcomeReason,
      joeOutcomeRecordedAt: project.joeOutcomeRecordedAt,
      permReject: project.permReject,
      latestSubmission: {
        submissionId: latestSubmission.submissionId,
        silentReject: latestSubmission.silentReject,
        approvalStatus: latestSubmission.approvalStatus,
        reviewPassed: latestSubmission.reviewPassed,
      },
    };

    const ops: any[] = [
      this.prisma.project.update({
        where: { projectId },
        data: {
          joeProjectId: null,
          joeFraudPassed: null,
          joeFraudReviewedAt: null,
          joeReviewResult: null,
          joeTrustScore: null,
          joeJustification: null,
          joeCreditedHours: null,
          joeDeflateHours: null,
          joeHackatimeRanges: Prisma.DbNull,
          joeOutcomeStatus: null,
          joeOutcomeReason: null,
          joeOutcomeRecordedAt: null,
          permReject: false,
        },
      }),
    ];

    // Only un-finalize the latest submission when it was Joe-silent-rejected.
    // reviewPassed is intentionally untouched.
    if (latestSubmission.silentReject) {
      ops.push(
        this.prisma.submission.update({
          where: { submissionId: latestSubmission.submissionId },
          data: { silentReject: false, approvalStatus: 'pending' },
        }),
      );
    }

    ops.push(
      this.prisma.submissionAuditLog.create({
        data: {
          submissionId: latestSubmission.submissionId,
          adminId: adminUserId,
          action: AUDIT_ACTIONS.fraudRequeued,
          changes: { prior } as any,
        },
      }),
    );

    await this.prisma.$transaction(ops);

    // Resubmit to Robert with a fresh dedup suffix. Without it, Robert's
    // dedup-by-externalId would return the existing project and its prior
    // decision (which is what we're trying to overturn). It only goes now if
    // the latest submission is reviewer-approved (e.g. a silent reject);
    // otherwise the next reviewer approval sends it. Fire-and-forget —
    // submitAndPersist never throws and audits its own outcome.
    void this.fraudReviewService.submitAndPersist(projectId, {
      dedupSuffix: `requeue-${Date.now()}`,
    });

    const updated = await this.prisma.project.findUniqueOrThrow({
      where: { projectId },
      select: AdminService.FRAUD_REVIEW_PROJECT_SELECT,
    });

    return {
      success: true,
      project: this.shapeFraudReviewProject(updated),
    };
  }

}
