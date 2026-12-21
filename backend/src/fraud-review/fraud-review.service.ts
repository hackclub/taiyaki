import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { SubmissionApprovalService } from '../submission-approval/submission-approval.service';
import {
  AUDIT_ACTIONS,
  SYSTEM_ACTOR_ID,
} from '../submission-approval/audit-actions';
import {
  isFraudReviewConfigured,
  robertApiKey,
  robertBaseUrl,
} from './robert-config';
import {
  buildSubmitPayload,
  outcomeFor,
  parseSubmissionId,
  readyForFraudReview,
  sameHackatimeRanges,
  verdictFrom,
  type RobertProject,
  type RobertState,
  type SubmitProjectPayload,
} from './robert-mapping';

const FRAUD_POLL_INTERVAL_MS = 5 * 60 * 1000;
// A project Robert refuses (no Hackatime projects, bad repo link…) is retried
// at most this often, so one bad project doesn't write an audit row every tick.
const ENQUEUE_RETRY_BACKOFF_MS = 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20_000;
const PAGE_SIZE = 100;
// Stops a list loop if Robert ever ignores `offset` (10,000 projects per state).
const MAX_PAGES = 100;

/** States before a decision. Decided projects are read one at a time, only when needed. */
const OPEN_STATES: RobertState[] = [
  'awaiting_review',
  'awaiting_outcome',
  'rejected_fraud',
];

export interface FraudPollResult {
  submitted: number;
  updated: number;
  outcomesSent: number;
}

export class RobertApiError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(`Robert ${status}: ${detail}`);
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : JSON.stringify(error);
}

/**
 * Fraud review through Robert, Telescreen's YSWS review desk (Joe's successor).
 *
 * A ship goes to Robert as its own project once a Taiyaki reviewer approves it
 * (reviewers go first, so the fraud team only sees projects worth paying out).
 * A Telescreen fraud reviewer scores it from 1 to 10: 4 or below is a final
 * fraud rejection (`rejected_fraud`), anything higher moves it to
 * `awaiting_outcome`. That score is our fraud gate (`Project.joeFraudPassed`;
 * the columns keep their Joe-era names). Once it passes, the ship waits on
 * tier 2, which pays at most the ship's Hackatime hours minus `deflateHours`.
 * The poll then records the final decision back in Robert as the outcome.
 */
@Injectable()
export class FraudReviewService {
  private readonly logger = new Logger(FraudReviewService.name);
  private readonly baseUrl = robertBaseUrl();
  private readonly apiKey = robertApiKey();
  private readonly enabled = isFraudReviewConfigured();
  // The 5-minute interval and reviewers' "Refresh Queue" share one run, so
  // two polls never overlap and write duplicate audit rows.
  private inFlightPoll: Promise<FraudPollResult> | null = null;

  constructor(
    private prisma: PrismaService,
    private submissionApprovalService: SubmissionApprovalService,
  ) {
    if (!this.enabled) {
      this.logger.warn(
        'Fraud review not configured — set ROBERT_API_KEY to enable Robert',
      );
    } else {
      this.logger.log(`Fraud review enabled — Robert at ${this.baseUrl}`);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}/api/v1/ysws${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const message =
        data && typeof (data as { message?: unknown }).message === 'string'
          ? (data as { message: string }).message
          : text.slice(0, 300) || response.statusText;
      throw new RobertApiError(response.status, message);
    }
    return data as T;
  }

  /** Submit one ship. Robert dedupes on externalId, so a retry returns the same id. */
  private async submitProject(payload: SubmitProjectPayload): Promise<string> {
    const data = await this.request<{ id?: string }>(
      'POST',
      '/projects',
      payload,
    );
    if (!data?.id) {
      throw new Error(
        `Robert accepted the project but returned no id: ${JSON.stringify(data)}`,
      );
    }
    return data.id;
  }

  private async listProjects(state: RobertState): Promise<RobertProject[]> {
    const projects: RobertProject[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await this.request<{
        total: number;
        projects: RobertProject[];
      }>(
        'GET',
        `/projects?state=${state}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
      );
      projects.push(...data.projects);
      if (data.projects.length < PAGE_SIZE || projects.length >= data.total) {
        break;
      }
    }
    return projects;
  }

  /** A single project, or null when Robert no longer has it (deleted). */
  private async getProject(robertId: string): Promise<RobertProject | null> {
    try {
      const data = await this.request<{ project: RobertProject }>(
        'GET',
        `/projects/${encodeURIComponent(robertId)}`,
      );
      return data.project;
    } catch (error) {
      if (error instanceof RobertApiError && error.status === 404) return null;
      throw error;
    }
  }

  /**
   * Send a project's latest ship to Robert and store the returned id on the
   * project. Only a ship a reviewer has approved and that is still waiting on
   * the fraud gate is sent (see `readyForFraudReview`); anything else is a
   * no-op, so callers can fire this after any verdict. Never throws: a refusal
   * is written to the audit log as fraud_enqueue_failed with Robert's reason.
   * Returns true when enqueued.
   *
   * `opts.dedupSuffix` makes a new externalId, so an admin requeue gets a fresh
   * review instead of the existing project.
   */
  async submitAndPersist(
    projectId: number,
    opts: { dedupSuffix?: string } = {},
  ): Promise<boolean> {
    if (!this.enabled) return false;

    let latestSubmissionId: number | undefined;
    try {
      const project = await this.prisma.project.findUnique({
        where: { projectId },
        select: {
          projectId: true,
          projectTitle: true,
          repoUrl: true,
          playableUrl: true,
          nowHackatimeProjects: true,
          deletedAt: true,
          joeProjectId: true,
          user: { select: { hackatimeAccount: true, slackUserId: true } },
          submissions: {
            orderBy: { createdAt: 'desc' },
            select: {
              submissionId: true,
              createdAt: true,
              approvalStatus: true,
              reviewPassed: true,
            },
          },
        },
      });

      if (!project || project.deletedAt || project.joeProjectId) return false;
      const [latest, ...earlier] = project.submissions;
      if (!latest || !readyForFraudReview(latest)) return false;
      latestSubmissionId = latest.submissionId;

      const priorApproval = earlier.find(
        (s) => s.approvalStatus === 'approved',
      );
      const payload = buildSubmitPayload(
        project,
        latest,
        priorApproval,
        opts.dedupSuffix,
      );
      const robertId = await this.submitProject(payload);

      // createSubmission and the poll can both enqueue the same ship; Robert
      // returns the same id for both, and only the first write is audited.
      const { count } = await this.prisma.project.updateMany({
        where: { projectId, joeProjectId: null },
        data: { joeProjectId: robertId },
      });
      if (count > 0) {
        await this.prisma.submissionAuditLog.create({
          data: {
            submissionId: latest.submissionId,
            adminId: SYSTEM_ACTOR_ID,
            action: AUDIT_ACTIONS.fraudEnqueued,
            changes: {
              joeProjectId: robertId,
              externalId: payload.externalId,
              window: payload.window,
              hackatimeProjects: payload.hackatimeProjects,
            },
          },
        });
      }
      return count > 0;
    } catch (error) {
      const message = describeError(error);
      this.logger.error(
        `Robert submit failed for project ${projectId}: ${message}`,
      );
      if (latestSubmissionId !== undefined) {
        try {
          await this.prisma.submissionAuditLog.create({
            data: {
              submissionId: latestSubmissionId,
              adminId: SYSTEM_ACTOR_ID,
              action: AUDIT_ACTIONS.fraudEnqueueFailed,
              changes: { error: message },
            },
          });
        } catch (logError) {
          this.logger.error(
            `failed to write fraud_enqueue_failed audit for project ${projectId}`,
            logError,
          );
        }
      }
      return false;
    }
  }

  /**
   * Runs every 5 minutes, and on demand from the reviewer "Refresh Queue"
   * button. Three steps:
   * 1. send reviewer-approved ships Robert never got (it was down, or refused
   *    them),
   * 2. copy Robert's fraud verdicts onto our projects and re-run the
   *    approval state machine,
   * 3. record our reviewers' final decisions as Robert outcomes.
   */
  @Interval(FRAUD_POLL_INTERVAL_MS)
  pollPendingProjects(): Promise<FraudPollResult> {
    if (!this.enabled) {
      return Promise.resolve({ submitted: 0, updated: 0, outcomesSent: 0 });
    }
    if (this.inFlightPoll === null) {
      this.inFlightPoll = this.runPoll().finally(() => {
        this.inFlightPoll = null;
      });
    }
    return this.inFlightPoll;
  }

  private async runPoll(): Promise<FraudPollResult> {
    const startedAt = Date.now();
    const submitted = await this.enqueueMissing();

    const open = new Map<string, RobertProject>();
    try {
      for (const state of OPEN_STATES) {
        for (const project of await this.listProjects(state)) {
          open.set(project.id, project);
        }
      }
    } catch (error) {
      // Without the full open set, "missing" can't be told apart from
      // "decided", so skip syncing rather than read every project singly.
      this.logger.error(
        `poll: listing Robert projects failed, skipping sync: ${describeError(error)}`,
      );
      return { submitted, updated: 0, outcomesSent: 0 };
    }

    const updated = await this.syncFraudVerdicts(open);
    const outcomesSent = await this.sendOutcomes(open);

    this.logger.log(
      `poll done: submitted=${submitted}, updated=${updated}, outcomesSent=${outcomesSent}, open=${open.size}, durationMs=${Date.now() - startedAt}`,
    );
    return { submitted, updated, outcomesSent };
  }

  /**
   * Step 1. The safety net behind the send on reviewer approval: projects
   * whose pending submission a reviewer approved but that never reached
   * Robert. Unreviewed and reviewer-rejected ships are never sent.
   */
  private async enqueueMissing(): Promise<number> {
    const candidates = await this.prisma.project.findMany({
      where: {
        deletedAt: null,
        joeProjectId: null,
        joeFraudPassed: null,
        submissions: {
          some: { approvalStatus: 'pending', reviewPassed: true },
        },
      },
      select: {
        projectId: true,
        submissions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { submissionId: true },
        },
      },
    });
    if (candidates.length === 0) return 0;

    const latestIds = candidates
      .map((c) => c.submissions[0]?.submissionId)
      .filter((id): id is number => id !== undefined);
    const recentFailures = await this.prisma.submissionAuditLog.findMany({
      where: {
        submissionId: { in: latestIds },
        action: AUDIT_ACTIONS.fraudEnqueueFailed,
        createdAt: { gte: new Date(Date.now() - ENQUEUE_RETRY_BACKOFF_MS) },
      },
      select: { submissionId: true },
    });
    const backingOff = new Set(recentFailures.map((f) => f.submissionId));

    let submitted = 0;
    for (const candidate of candidates) {
      const latestId = candidate.submissions[0]?.submissionId;
      if (latestId === undefined || backingOff.has(latestId)) continue;
      if (await this.submitAndPersist(candidate.projectId)) submitted++;
    }
    return submitted;
  }

  /**
   * Step 2. Every project sent to Robert whose verdict we don't have yet, or
   * that still has a pending submission waiting on the gate.
   */
  private async syncFraudVerdicts(
    open: Map<string, RobertProject>,
  ): Promise<number> {
    const projects = await this.prisma.project.findMany({
      where: {
        deletedAt: null,
        joeProjectId: { not: null },
        OR: [
          { submissions: { some: { approvalStatus: 'pending' } } },
          { joeFraudPassed: null },
        ],
      },
      select: {
        projectId: true,
        joeProjectId: true,
        joeFraudPassed: true,
        joeTrustScore: true,
        joeJustification: true,
        joeCreditedHours: true,
        joeDeflateHours: true,
        joeHackatimeRanges: true,
      },
    });

    let updated = 0;
    for (const project of projects) {
      const robertId = project.joeProjectId;
      if (!robertId) continue;
      try {
        let robertProject = open.get(robertId) ?? null;
        if (!robertProject) {
          if (project.joeFraudPassed !== null) {
            // Already resolved and since decided in Robert. Nothing new to
            // copy; just let any pending submission finalize.
            await this.submissionApprovalService.onFraudStatusChanged(
              project.projectId,
            );
            continue;
          }
          // Not open and never seen resolved: decided in Robert between two
          // polls, or deleted there. Read it directly.
          robertProject = await this.getProject(robertId);
          if (!robertProject) {
            this.logger.warn(
              `Robert no longer has ${robertId} (project ${project.projectId}); it will be sent again`,
            );
            await this.prisma.project.updateMany({
              where: { projectId: project.projectId, joeProjectId: robertId },
              data: { joeProjectId: null },
            });
            continue;
          }
        }
        if (await this.applyVerdict(project, robertProject)) updated++;
      } catch (error) {
        // One bad project must not stop the rest of the tick.
        this.logger.error(
          `poll: syncing project ${project.projectId} failed: ${describeError(error)}`,
        );
      }
    }
    return updated;
  }

  /** Copy one Robert verdict onto the project. Returns true when anything changed. */
  private async applyVerdict(
    project: {
      projectId: number;
      joeFraudPassed: boolean | null;
      joeTrustScore: number | null;
      joeJustification: string | null;
      joeCreditedHours: number | null;
      joeDeflateHours: number | null;
      joeHackatimeRanges: unknown;
    },
    robertProject: RobertProject,
  ): Promise<boolean> {
    const verdict = verdictFrom(robertProject);
    if (!verdict) return false;

    // Credited and deflate hours are compared too, so a fraud reviewer editing
    // `deflateHours` while the ship waits on tier 2 reaches us on the next poll.
    const changed =
      project.joeFraudPassed !== verdict.passed ||
      project.joeTrustScore !== verdict.trustScore ||
      project.joeJustification !== verdict.justification ||
      project.joeCreditedHours !== verdict.creditedHours ||
      project.joeDeflateHours !== verdict.deflateHours ||
      !sameHackatimeRanges(project.joeHackatimeRanges, verdict.hackatimeRanges);

    if (changed) {
      const outcome = robertProject.outcome;
      const { count } = await this.prisma.project.updateMany({
        where: { projectId: project.projectId, joeProjectId: robertProject.id },
        data: {
          joeFraudPassed: verdict.passed,
          joeFraudReviewedAt: robertProject.review?.at
            ? new Date(robertProject.review.at)
            : new Date(),
          joeTrustScore: verdict.trustScore,
          joeJustification: verdict.justification,
          joeCreditedHours: verdict.creditedHours,
          joeDeflateHours: verdict.deflateHours,
          joeHackatimeRanges: verdict.hackatimeRanges ?? Prisma.DbNull,
          ...(outcome
            ? {
                joeOutcomeStatus: outcome.status,
                joeOutcomeReason: outcome.reason,
                joeOutcomeRecordedAt: new Date(outcome.at),
              }
            : {}),
        },
      });
      // Re-enqueued while we were reading Robert: this verdict is stale.
      if (count === 0) return false;

      if (project.joeFraudPassed === null) {
        const pending = await this.prisma.submission.findMany({
          where: { projectId: project.projectId, approvalStatus: 'pending' },
          select: { submissionId: true },
        });
        for (const submission of pending) {
          await this.prisma.submissionAuditLog.create({
            data: {
              submissionId: submission.submissionId,
              adminId: SYSTEM_ACTOR_ID,
              action: AUDIT_ACTIONS.fraudResolved,
              changes: {
                joeFraudPassed: verdict.passed,
                joeTrustScore: verdict.trustScore,
                joeJustification: verdict.justification,
                joeCreditedHours: verdict.creditedHours,
                joeDeflateHours: verdict.deflateHours,
                joeHackatimeRanges: verdict.hackatimeRanges,
                robertState: robertProject.state,
                joeProjectId: robertProject.id,
              },
            },
          });
        }
      }
    }

    // The gate may have just resolved: re-run the state machine for every
    // pending submission (it is idempotent).
    await this.submissionApprovalService.onFraudStatusChanged(
      project.projectId,
    );
    return changed;
  }

  /**
   * Step 3. A Robert project in awaiting_outcome is waiting on the organizer,
   * which is us. Once the ship it was created for is finalized here, record
   * that decision there.
   */
  private async sendOutcomes(
    open: Map<string, RobertProject>,
  ): Promise<number> {
    const awaiting = new Map<number, RobertProject>();
    for (const robertProject of open.values()) {
      if (robertProject.state !== 'awaiting_outcome') continue;
      const submissionId = parseSubmissionId(robertProject.externalId);
      if (submissionId !== null) awaiting.set(submissionId, robertProject);
    }
    if (awaiting.size === 0) return 0;

    const submissions = await this.prisma.submission.findMany({
      where: { submissionId: { in: [...awaiting.keys()] } },
      select: {
        submissionId: true,
        projectId: true,
        approvalStatus: true,
        reviewPassed: true,
        hoursJustification: true,
      },
    });

    let sent = 0;
    for (const submission of submissions) {
      const robertProject = awaiting.get(submission.submissionId);
      const decision = outcomeFor(submission);
      if (!robertProject || !decision) continue;
      try {
        const result = await this.request<{
          outcome: {
            status: 'approved' | 'rejected';
            reason: string | null;
            at: string;
          };
        }>(
          'POST',
          `/projects/${encodeURIComponent(robertProject.id)}/outcome`,
          decision,
        );
        await this.prisma.project.updateMany({
          where: {
            projectId: submission.projectId,
            joeProjectId: robertProject.id,
          },
          data: {
            joeOutcomeStatus: result.outcome.status,
            joeOutcomeReason: result.outcome.reason,
            joeOutcomeRecordedAt: new Date(result.outcome.at),
          },
        });
        await this.prisma.submissionAuditLog.create({
          data: {
            submissionId: submission.submissionId,
            adminId: SYSTEM_ACTOR_ID,
            action: AUDIT_ACTIONS.fraudOutcomeSent,
            changes: {
              joeProjectId: robertProject.id,
              status: decision.status,
              reason: decision.reason ?? null,
            },
          },
        });
        sent++;
      } catch (error) {
        // 409: decided in Robert since we listed it. The next tick reads it.
        if (error instanceof RobertApiError && error.status === 409) continue;
        this.logger.error(
          `poll: recording outcome for submission ${submission.submissionId} failed: ${describeError(error)}`,
        );
      }
    }
    return sent;
  }
}
