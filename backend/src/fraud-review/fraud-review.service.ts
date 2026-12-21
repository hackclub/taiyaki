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
  ROBERT_API_VERSION,
  robertApiKey,
  robertBaseUrl,
} from './robert-config';
import {
  buildSubmitPayload,
  isAwaitingOutcome,
  isUndecided,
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
const OPEN_STATES: RobertState[] = ['awaiting_review', 'pending_rejection'];

/** What the poll needs to know about one of our projects. */
const SYNC_SELECT = {
  projectId: true,
  joeProjectId: true,
  joeFraudPassed: true,
  joeFraudReviewedAt: true,
  joeReviewResult: true,
  joeJustification: true,
  joeCreditedHours: true,
  joeDeflateHours: true,
  joeHackatimeRanges: true,
} as const;
type SyncProject = Prisma.ProjectGetPayload<{ select: typeof SYNC_SELECT }>;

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
 * The Fraud Squad passes it, passes it with a deduction, rejects it as fraud or
 * says it couldn't be reviewed. That result is our fraud gate
 * (`Project.joeFraudPassed` and `joeReviewResult`; the columns keep their
 * Joe-era names). Once it passes, the ship waits on tier 2, which pays at most
 * the ship's Hackatime hours minus `deflateHours`. If Robert is still waiting
 * for our decision, the poll records it there as the outcome.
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
        'Robert-Version': ROBERT_API_VERSION,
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
      select: SYNC_SELECT,
    });

    let updated = 0;
    for (const project of projects) {
      const robertId = project.joeProjectId;
      if (!robertId) continue;
      try {
        // Anything reviewed is read on its own: lists leave out `spans` (the
        // Hackatime dates), and a decided project isn't in the open lists. A
        // ship already past the gate is read too, because the Fraud Squad can
        // revert a pass, and a fraud rejection is just another `decided`.
        const listed = open.get(robertId);
        const robertProject =
          listed && isUndecided(listed)
            ? listed
            : await this.getProject(robertId);
        if (!robertProject) {
          if (project.joeFraudPassed !== null) {
            // We already have its verdict, so sending it again would only ask
            // for a second review. Let any pending submission finalize.
            await this.submissionApprovalService.onFraudStatusChanged(
              project.projectId,
            );
            continue;
          }
          this.logger.warn(
            `Robert no longer has ${robertId} (project ${project.projectId}); it will be sent again`,
          );
          await this.prisma.project.updateMany({
            where: { projectId: project.projectId, joeProjectId: robertId },
            data: { joeProjectId: null },
          });
          continue;
        }
        const changed = isUndecided(robertProject)
          ? await this.reopenVerdict(project, robertProject)
          : await this.applyVerdict(project, robertProject);
        if (changed) updated++;
      } catch (error) {
        // One bad project must not stop the rest of the tick.
        this.logger.error(
          `poll: syncing project ${project.projectId} failed: ${describeError(error)}`,
        );
      }
    }
    return updated;
  }

  /**
   * Robert has no decision on this project. Normally we don't either and there
   * is nothing to do. But if we stored a pass and the Fraud Squad has since
   * reverted it or opened a case, take the pass back, so the ship leaves tier 2
   * and can't be paid until Robert decides again. Returns true when it did.
   */
  private async reopenVerdict(
    project: SyncProject,
    robertProject: RobertProject,
  ): Promise<boolean> {
    if (project.joeFraudPassed !== true) return false;

    const { count } = await this.prisma.project.updateMany({
      where: {
        projectId: project.projectId,
        joeProjectId: robertProject.id,
        joeFraudPassed: true,
        // Not one tier 2 paid while we were reading Robert.
        submissions: { some: { approvalStatus: 'pending' } },
      },
      data: {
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
      },
    });
    if (count === 0) return false;

    this.logger.warn(
      `Robert reopened ${robertProject.id} (project ${project.projectId}, now ${robertProject.state}); its pass is on hold`,
    );
    await this.auditPending(project.projectId, AUDIT_ACTIONS.fraudReopened, {
      robertState: robertProject.state,
      joeProjectId: robertProject.id,
      prior: {
        joeFraudPassed: project.joeFraudPassed,
        joeFraudReviewedAt: project.joeFraudReviewedAt?.toISOString() ?? null,
        joeReviewResult: project.joeReviewResult,
        joeJustification: project.joeJustification,
        joeCreditedHours: project.joeCreditedHours,
        joeDeflateHours: project.joeDeflateHours,
      },
    });
    return true;
  }

  /** One system audit entry on each of the project's pending submissions. */
  private async auditPending(
    projectId: number,
    action: string,
    changes: Prisma.InputJsonObject,
  ): Promise<void> {
    const pending = await this.prisma.submission.findMany({
      where: { projectId, approvalStatus: 'pending' },
      select: { submissionId: true },
    });
    for (const { submissionId } of pending) {
      await this.prisma.submissionAuditLog.create({
        data: { submissionId, adminId: SYSTEM_ACTOR_ID, action, changes },
      });
    }
  }

  /** Copy one Robert verdict onto the project. Returns true when anything changed. */
  private async applyVerdict(
    project: SyncProject,
    robertProject: RobertProject,
  ): Promise<boolean> {
    const verdict = verdictFrom(robertProject);
    if (!verdict) {
      // Withdrawn, or something Robert added since. Leave the gate as it is:
      // an admin can reset the fraud review to send the ship again.
      this.logger.warn(
        `Robert project ${robertProject.id} (project ${project.projectId}) has no verdict we can use: state=${robertProject.state}, result=${robertProject.review?.result ?? null}`,
      );
      return false;
    }

    // Credited and deflate hours are compared too, so a fraud reviewer editing
    // `deflateHours` while the ship waits on tier 2 reaches us on the next poll.
    const changed =
      project.joeFraudPassed !== verdict.passed ||
      project.joeReviewResult !== verdict.result ||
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
          joeReviewResult: verdict.result,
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

      if (project.joeFraudPassed !== verdict.passed) {
        await this.auditPending(
          project.projectId,
          AUDIT_ACTIONS.fraudResolved,
          {
            joeFraudPassed: verdict.passed,
            joeReviewResult: verdict.result,
            joeJustification: verdict.justification,
            joeCreditedHours: verdict.creditedHours,
            joeDeflateHours: verdict.deflateHours,
            joeHackatimeRanges: verdict.hackatimeRanges,
            robertState: robertProject.state,
            joeProjectId: robertProject.id,
          },
        );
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
   * Step 3. A project Robert has reviewed but not decided is waiting on the
   * organizer, which is us (see `isAwaitingOutcome`). Once the ship it was
   * created for is finalized here, record that decision there. Robert approves
   * most passes by itself, so this is mainly for `could_not_review`.
   */
  private async sendOutcomes(
    open: Map<string, RobertProject>,
  ): Promise<number> {
    const awaiting = new Map<number, RobertProject>();
    for (const robertProject of open.values()) {
      if (!isAwaitingOutcome(robertProject)) continue;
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
