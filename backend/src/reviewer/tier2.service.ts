import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  SubmissionApprovalService,
  type SubmissionWithProject,
} from '../submission-approval/submission-approval.service';
import { AUDIT_ACTIONS } from '../submission-approval/audit-actions';
import {
  HOURS_EPSILON,
  computePayout,
  hasLargeCountGap,
  newTrackedHours,
  roundHours,
  tier2HoursProblem,
  type PayoutBreakdown,
} from '../submission-approval/payout';
import { buildApprovedProjectFields } from '../airtable/approved-project-fields';
import {
  REQUIRED_JUSTIFICATION_LINES,
  missingJustificationLines,
} from '../submission-approval/justification-format';
import { isFraudReviewConfigured } from '../fraud-review/robert-config';
import { Role } from '../auth/enums/role.enum';
import { hasRole } from '../auth/roles.util';
import {
  Tier2ApproveDto,
  Tier2PreviewDto,
  Tier2RejectDto,
} from './dto/review-submission.dto';
import type {
  Tier2AirtableFieldResponse,
  Tier2DetailResponse,
  Tier2PreviewResponse,
  Tier2QueueItemResponse,
  Tier2ResultResponse,
} from './dto/reviewer-response.dto';

export interface Tier2Viewer {
  userId: number;
  roles: string[];
}

/** Airtable fields only admins see in the preview (data scoping: no email, birthday or address). */
const PRIVATE_AIRTABLE_FIELDS = new Set([
  'Email',
  'Birthday',
  'Address (Line 1)',
  'Address (Line 2)',
  'City',
  'State / Province',
  'ZIP / Postal Code',
]);

/** Words a fraud reviewer uses when asking for hours off in free text. */
const DEDUCTION_WORDS =
  /\b(deduct|deflat|reduc|remov|subtract|minus|take\s+off|cut)\w*/i;

/** The prior approved ship's figures a payout builds on. */
interface PriorShip {
  approvedHours: number | null;
  hackatimeHours: number | null;
}

/**
 * Tier 2: the last check before a ship pays out. A ship lands here once its
 * reviewer approved it and Robert let it through; it stays `pending` (so the user
 * sees "verifying hours" and nothing is paid) until a tier 2 reviewer approves
 * or rejects it. See docs/review-gates.md.
 */
@Injectable()
export class Tier2Service {
  constructor(
    private prisma: PrismaService,
    private approval: SubmissionApprovalService,
  ) {}

  private fraudEnabled(): boolean {
    return isFraudReviewConfigured();
  }

  /** Where clause for ships waiting on tier 2. */
  private awaitingWhere() {
    return {
      approvalStatus: 'pending' as const,
      reviewPassed: true,
      tier2ReviewedAt: null,
      project: {
        deletedAt: null,
        ...(this.fraudEnabled() ? { joeFraudPassed: true } : {}),
      },
    };
  }

  private isAwaiting(submission: SubmissionWithProject): boolean {
    return (
      submission.approvalStatus === 'pending' &&
      submission.reviewPassed === true &&
      !submission.tier2ReviewedAt &&
      !submission.project.deletedAt &&
      (!this.fraudEnabled() || submission.project.joeFraudPassed === true)
    );
  }

  private async load(submissionId: number): Promise<SubmissionWithProject> {
    const submission = await this.prisma.submission.findUnique({
      where: { submissionId },
      include: { project: { include: { user: true } } },
    });
    if (!submission) {
      throw new NotFoundException(`Submission ${submissionId} not found`);
    }
    return submission;
  }

  private async loadAwaiting(
    submissionId: number,
  ): Promise<SubmissionWithProject> {
    const submission = await this.load(submissionId);
    if (!this.isAwaiting(submission)) {
      throw new ConflictException(
        "This ship isn't waiting on tier 2. Reload to see where it is.",
      );
    }
    return submission;
  }

  private async priorShip(submission: {
    submissionId: number;
    projectId: number;
    createdAt: Date;
  }): Promise<PriorShip | null> {
    return this.prisma.submission.findFirst({
      where: {
        projectId: submission.projectId,
        submissionId: { not: submission.submissionId },
        approvalStatus: 'approved',
        createdAt: { lt: submission.createdAt },
      },
      orderBy: { createdAt: 'desc' },
      select: { approvedHours: true, hackatimeHours: true },
    });
  }

  private payoutOf(
    submission: {
      approvedHours: number | null;
      reviewerApprovedHours: number | null;
      hackatimeHours: number | null;
      project: {
        joeCreditedHours: number | null;
        joeDeflateHours: number | null;
      };
    },
    prior: PriorShip | null,
  ): PayoutBreakdown {
    return computePayout({
      reviewerApprovedHours:
        submission.reviewerApprovedHours ?? submission.approvedHours ?? 0,
      priorPaidHours: prior?.approvedHours ?? 0,
      trackedHours: newTrackedHours(
        submission.hackatimeHours,
        prior?.hackatimeHours ?? null,
      ),
      creditedHours: submission.project.joeCreditedHours,
      deflateHours: submission.project.joeDeflateHours,
    });
  }

  private warningsFor(
    project: {
      joeReviewResult: string | null;
      joeCreditedHours: number | null;
      joeDeflateHours: number | null;
      joeJustification: string | null;
      joeOutcomeReason: string | null;
    },
    payout: PayoutBreakdown,
  ): string[] {
    const warnings: string[] = [];
    if (project.joeReviewResult === 'could_not_review') {
      warnings.push(
        "The Fraud Squad couldn't review this ship, so nobody has cleared it for fraud. Read Robert's note and check the time yourself before paying.",
      );
    }
    if (!this.fraudEnabled()) {
      warnings.push(
        "Fraud review isn't switched on, so Robert didn't check this ship.",
      );
    } else if (project.joeCreditedHours == null) {
      warnings.push(
        "Robert didn't report its own hour count, so there's nothing to compare Hackatime's hours with.",
      );
    } else if (hasLargeCountGap(payout)) {
      warnings.push(
        `Robert counted ${payout.creditedHours}h where Hackatime tracked ${payout.trackedHours}h. Robert usually counts a little lower, but this gap is large. Check the hour breakdown before paying.`,
      );
    }
    if (payout.trackedHours == null) {
      warnings.push(
        "This ship has no Hackatime hours saved, so nothing caps the reviewer's hours. Check the hour breakdown before paying.",
      );
    }
    const robertText = [project.joeJustification, project.joeOutcomeReason]
      .filter(Boolean)
      .join('\n');
    if (
      !project.joeDeflateHours &&
      project.joeReviewResult === 'pass_with_deduction'
    ) {
      warnings.push(
        'Robert passed this ship with a deduction, but deflateHours is empty, so nothing comes off. Read the note and lower the hours to match.',
      );
    } else if (!project.joeDeflateHours && DEDUCTION_WORDS.test(robertText)) {
      warnings.push(
        "Robert's note mentions a deduction, but deflateHours is empty. Read the note and lower the hours if it asks for that.",
      );
    }
    if (payout.heldBackHours > HOURS_EPSILON) {
      warnings.push(
        `${payout.heldBackHours}h of the reviewer's hours is over what this ship's Hackatime hours allow and won't be paid.`,
      );
    }
    return warnings;
  }

  private reviewedBy(
    submission: { reviewedBy: string | null },
    viewer: Tier2Viewer,
  ): boolean {
    return submission.reviewedBy === String(viewer.userId);
  }

  /** Admins (and superadmins) may pay more than the cap, with a note. */
  private canExceedCap(viewer: Tier2Viewer): boolean {
    return hasRole(viewer.roles, Role.Admin);
  }

  private async namesFor(
    ids: Array<string | number | null>,
  ): Promise<Map<number, string>> {
    const unique = [
      ...new Set(
        ids
          .map((id) => (id == null ? NaN : Number(id)))
          .filter((id) => Number.isFinite(id)),
      ),
    ];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { userId: { in: unique } },
      select: { userId: true, firstName: true, lastName: true },
    });
    return new Map(
      users.map((u) => [u.userId, `${u.firstName} ${u.lastName}`]),
    );
  }

  /** Ships waiting on tier 2, longest-waiting first. */
  async getQueue(viewer: Tier2Viewer): Promise<Tier2QueueItemResponse[]> {
    const submissions = await this.prisma.submission.findMany({
      where: this.awaitingWhere(),
      select: {
        submissionId: true,
        projectId: true,
        createdAt: true,
        approvedHours: true,
        reviewerApprovedHours: true,
        hackatimeHours: true,
        reviewedBy: true,
        reviewedAt: true,
        project: {
          select: {
            projectTitle: true,
            projectType: true,
            joeReviewResult: true,
            joeFraudReviewedAt: true,
            joeCreditedHours: true,
            joeDeflateHours: true,
            joeJustification: true,
            joeOutcomeReason: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    const names = await this.namesFor(submissions.map((s) => s.reviewedBy));

    const items = await Promise.all(
      submissions.map(async (s) => {
        const payout = this.payoutOf(s, await this.priorShip(s));
        const waitingSince = new Date(
          Math.max(
            s.createdAt.getTime(),
            s.reviewedAt?.getTime() ?? 0,
            s.project.joeFraudReviewedAt?.getTime() ?? 0,
          ),
        );
        const reviewerId = Number(s.reviewedBy);
        return {
          submissionId: s.submissionId,
          projectId: s.projectId,
          projectTitle: s.project.projectTitle,
          projectType: s.project.projectType,
          userName: `${s.project.user.firstName} ${s.project.user.lastName}`,
          reviewerName: Number.isFinite(reviewerId)
            ? (names.get(reviewerId) ?? `User ${reviewerId}`)
            : null,
          reviewedAt: s.reviewedAt,
          fraudReviewedAt: s.project.joeFraudReviewedAt,
          reviewResult: s.project.joeReviewResult,
          hackatimeHours: s.hackatimeHours,
          payout,
          reviewedByYou: this.reviewedBy(s, viewer),
          waitingSince,
          warnings: this.warningsFor(s.project, payout),
        };
      }),
    );
    return items.sort(
      (a, b) => a.waitingSince.getTime() - b.waitingSince.getTime(),
    );
  }

  /**
   * Everything tier 2 checks before paying: the hours (shipped, reviewer,
   * Robert, payable), Robert's verdict, and the justification and Airtable
   * record exactly as they'd be written if approved as is.
   */
  async getDetail(
    submissionId: number,
    viewer: Tier2Viewer,
  ): Promise<Tier2DetailResponse> {
    const submission = await this.loadAwaiting(submissionId);
    const { project } = submission;
    const prior = await this.priorShip(submission);
    const payout = this.payoutOf(submission, prior);

    const justificationPreview = await this.approval.buildJustificationFor(
      submission,
      {
        approvedHours: payout.payableHours,
        tier2Preview: { payout, note: null, reviewerId: viewer.userId },
      },
    );
    const airtableData = await this.approval.buildApprovedProjectData(
      submission,
      payout.payableHours,
      justificationPreview,
    );
    const fields = buildApprovedProjectFields(airtableData, {
      screenshotUrl: airtableData.project.screenshotUrl,
      approvedAt: new Date(),
      screenshotFilename: 'screenshot.png',
    });
    const isAdmin = hasRole(viewer.roles, Role.Admin);
    const airtablePreview: Tier2AirtableFieldResponse[] = Object.entries(
      fields,
    ).map(([field, raw]) => {
      // Values are strings and numbers, plus the Screenshot attachment list.
      const value = Array.isArray(raw)
        ? raw.map((a: { url?: string }) => a.url ?? '').join(', ')
        : typeof raw === 'string' || typeof raw === 'number'
          ? String(raw)
          : '';
      const masked = !isAdmin && PRIVATE_AIRTABLE_FIELDS.has(field);
      return {
        field,
        value: masked ? (value.trim() ? 'On file' : 'Missing') : value,
        masked,
      };
    });

    const names = await this.namesFor([submission.reviewedBy]);
    const reviewerId = Number(submission.reviewedBy);
    const reviewedByYou = this.reviewedBy(submission, viewer);
    const trackedHours = submission.hackatimeHours;
    const priorTrackedHours = prior?.hackatimeHours ?? null;

    return {
      submissionId: submission.submissionId,
      projectId: submission.projectId,
      projectTitle: project.projectTitle,
      payout,
      shipped: {
        trackedHours,
        priorTrackedHours,
        newTrackedHours: newTrackedHours(trackedHours, priorTrackedHours),
      },
      robert: {
        projectId: project.joeProjectId,
        reviewResult: project.joeReviewResult,
        justification: project.joeJustification,
        creditedHours: project.joeCreditedHours,
        deflateHours: project.joeDeflateHours,
        reviewedAt: project.joeFraudReviewedAt,
        outcomeStatus: project.joeOutcomeStatus,
        outcomeReason: project.joeOutcomeReason,
      },
      reviewer: {
        name: Number.isFinite(reviewerId)
          ? (names.get(reviewerId) ?? `User ${reviewerId}`)
          : null,
        reviewedAt: submission.reviewedAt,
        userFeedback: submission.hoursJustification,
      },
      justificationPreview,
      requiredJustificationLines: [...REQUIRED_JUSTIFICATION_LINES],
      airtablePreview,
      warnings: this.warningsFor(project, payout),
      reviewedByYou,
      canExceedCap: this.canExceedCap(viewer),
    };
  }

  /**
   * Approve and pay. The hours default to the payable figure; anyone may pay
   * less, only an admin more (with a note). The ship's own tier 1 reviewer may
   * do its tier 2 too. Stamps tier 2 on the row, then
   * re-runs the gates, which finalize the ship and fire the usual approval
   * side effects (balance, Airtable, notifications, Robert outcome).
   */
  async approve(
    submissionId: number,
    viewer: Tier2Viewer,
    dto: Tier2ApproveDto,
  ): Promise<Tier2ResultResponse> {
    const submission = await this.loadAwaiting(submissionId);
    const payout = this.payoutOf(submission, await this.priorShip(submission));
    const hours = roundHours(dto.approvedHours ?? payout.payableHours);
    const note = dto.note?.trim() || null;
    const problem = tier2HoursProblem(hours, payout, {
      canExceedCap: this.canExceedCap(viewer),
      note,
    });
    if (problem) throw new BadRequestException(problem);
    const justification = this.editedJustification(dto.justification);

    const { count } = await this.prisma.submission.updateMany({
      where: {
        submissionId,
        approvalStatus: 'pending',
        reviewPassed: true,
        tier2ReviewedAt: null,
        // A reviewer edit since the page loaded changes the payout.
        approvedHours: submission.approvedHours,
      },
      data: {
        reviewerApprovedHours: payout.reviewerApprovedHours,
        approvedHours: hours,
        tier2ReviewedAt: new Date(),
        tier2ReviewedById: viewer.userId,
        tier2Note: note,
        tier2Justification: justification,
      },
    });
    if (count === 0) {
      throw new ConflictException(
        'This ship changed while you were looking at it. Reload and check it again.',
      );
    }

    // Written before finalizing: the justification reads the payout from it.
    await this.prisma.submissionAuditLog.create({
      data: {
        submissionId,
        adminId: viewer.userId,
        action: AUDIT_ACTIONS.tier2Approve,
        approvedHours: hours,
        changes: {
          payout,
          approvedHours: hours,
          aboveCap: hours > payout.payableHours + HOURS_EPSILON,
          note,
          // Snapshotted for the justification: joe* fields move on at reship.
          hackatime: await this.approval.hackatimeFor(submission),
          // The text Airtable gets when the reviewer edited it (else generated).
          justificationEdited: justification !== null,
          ...(justification !== null ? { justification } : {}),
        } as unknown as Prisma.InputJsonValue,
      },
    });

    await this.approval.finalizeIfReady(submissionId, viewer.userId);
    return this.result(submissionId);
  }

  /**
   * The justification as it would be generated for the hours and note the
   * tier 2 reviewer has typed, so the editable text can follow them until the
   * reviewer edits it by hand.
   */
  async preview(
    submissionId: number,
    viewer: Tier2Viewer,
    dto: Tier2PreviewDto,
  ): Promise<Tier2PreviewResponse> {
    const submission = await this.loadAwaiting(submissionId);
    const payout = this.payoutOf(submission, await this.priorShip(submission));
    const justification = await this.approval.buildJustificationFor(
      submission,
      {
        approvedHours: roundHours(dto.approvedHours ?? payout.payableHours),
        tier2Preview: {
          payout,
          note: dto.note?.trim() || null,
          reviewerId: viewer.userId,
        },
      },
    );
    return { justification };
  }

  /**
   * A tier 2 reviewer's edited justification, trimmed, or null when they
   * didn't send one. Refused when it drops a line Hack Club requires.
   */
  private editedJustification(text: string | undefined): string | null {
    const trimmed = text?.trim();
    if (!trimmed) return null;
    const missing = missingJustificationLines(trimmed);
    if (missing.length > 0) {
      throw new BadRequestException(
        `The justification needs these lines for Hack Club to pay out: ${missing
          .map((line) => `"${line} …"`)
          .join(', ')}`,
      );
    }
    return trimmed;
  }

  /**
   * Reject at tier 2: a normal rejection the user hears about (and can reship
   * after), with Robert told `rejected`. The tier 1 reviewer stays on record.
   */
  async reject(
    submissionId: number,
    viewer: Tier2Viewer,
    dto: Tier2RejectDto,
  ): Promise<Tier2ResultResponse> {
    await this.loadAwaiting(submissionId);
    const userFeedback = dto.userFeedback.trim();
    if (!userFeedback) {
      throw new BadRequestException('Tell the user why it was rejected');
    }
    const note = dto.note?.trim() || null;

    const { count } = await this.prisma.submission.updateMany({
      where: {
        submissionId,
        approvalStatus: 'pending',
        reviewPassed: true,
        tier2ReviewedAt: null,
      },
      data: {
        reviewPassed: false,
        hoursJustification: userFeedback,
        pendingSendEmail: dto.sendEmail !== false,
        tier2ReviewedAt: new Date(),
        tier2ReviewedById: viewer.userId,
        tier2Note: note,
      },
    });
    if (count === 0) {
      throw new ConflictException(
        'This ship changed while you were looking at it. Reload and check it again.',
      );
    }

    await this.prisma.submissionAuditLog.create({
      data: {
        submissionId,
        adminId: viewer.userId,
        action: AUDIT_ACTIONS.tier2Reject,
        newStatus: 'rejected',
        changes: { userFeedback, note },
      },
    });

    await this.approval.finalizeIfReady(submissionId, viewer.userId);
    return this.result(submissionId);
  }

  private async result(submissionId: number): Promise<Tier2ResultResponse> {
    const after = await this.prisma.submission.findUniqueOrThrow({
      where: { submissionId },
      select: { approvalStatus: true, approvedHours: true },
    });
    return {
      success: true,
      submissionId,
      approvalStatus: after.approvalStatus,
      approvedHours: after.approvedHours,
    };
  }
}
