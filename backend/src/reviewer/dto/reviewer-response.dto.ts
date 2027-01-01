import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FRAUD_REVIEW_RESULTS } from '../../fraud-review/robert-mapping';

export class ScopedUserResponse {
  @ApiProperty()
  userId: number;

  /**
   * Slack username (the user's public Slack handle).
   * Null when the user has no slackUserId or Slack returns no record.
   * Reviewers intentionally do not see real first/last names.
   */
  @ApiProperty({ type: String, nullable: true })
  displayName: string | null;

  @ApiProperty({ type: String, nullable: true })
  slackUserId: string | null;

  @ApiProperty({ type: Number, nullable: true })
  age: number | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  hackatimeStartDate: Date | null;

  @ApiProperty({ type: String, nullable: true })
  country: string | null;
}

class QueueProjectResponse {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  @ApiProperty({ type: String, nullable: true })
  repoUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  readmeUrl: string | null;

  @ApiProperty({ type: Number, nullable: true })
  nowHackatimeHours: number | null;

  @ApiProperty({ type: [String] })
  nowHackatimeProjects: string[];

  /** Joe fraud-review project id, so a pasted Joe link resolves in search. */
  @ApiProperty({ type: String, nullable: true })
  joeProjectId: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  joeFraudPassed: boolean | null;

  @ApiProperty({ type: ScopedUserResponse })
  user: ScopedUserResponse;
}

export class ClaimInfoResponse {
  @ApiProperty()
  userId: number;

  @ApiProperty()
  firstName: string;

  @ApiProperty()
  lastName: string;

  @ApiProperty({ format: 'date-time' })
  claimedAt: Date;

  @ApiProperty({ format: 'date-time' })
  heartbeatAt: Date;

  // True when the holder has stopped heartbeating; UI may take over without prompting.
  @ApiProperty()
  isStale: boolean;

  // True when the requesting user holds the claim themselves.
  @ApiProperty()
  isMine: boolean;
}

export class MyRereviewResponse {
  @ApiProperty()
  previousSubmissionId: number;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  previousReviewedAt: Date | null;
}

export class SentToAdminInfoResponse {
  @ApiProperty({ format: 'date-time' })
  sentAt: Date;

  @ApiProperty({ type: Number, nullable: true })
  byUserId: number | null;

  /** Full name of the reviewer who escalated (reviewers see each other's real names). */
  @ApiProperty()
  byName: string;

  /** The reviewer's required explanation of why an admin needs to look. */
  @ApiProperty()
  note: string;
}

export class QueueItemResponse {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty({ type: Number, nullable: true })
  hackatimeHours: number | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: QueueProjectResponse })
  project: QueueProjectResponse;

  @ApiProperty({ type: ClaimInfoResponse, nullable: true })
  claim: ClaimInfoResponse | null;

  @ApiProperty({
    type: MyRereviewResponse,
    nullable: true,
    description:
      "Set when this submission is a reship after the requesting reviewer's own rejection — the same condition that triggers the Slack re-review ping. Null for everyone else.",
  })
  myRereview: MyRereviewResponse | null;

  @ApiProperty({
    type: SentToAdminInfoResponse,
    nullable: true,
    description:
      'Set when a reviewer escalated this submission to the secondary admin queue. Null for regular queue items.',
  })
  sentToAdmin: SentToAdminInfoResponse | null;
}

export class ClaimResultResponse {
  // True when the caller now holds the claim. False when blocked by an
  // active claim held by another reviewer (see `claim` for details).
  @ApiProperty()
  claimed: boolean;

  @ApiProperty({ type: ClaimInfoResponse, nullable: true })
  claim: ClaimInfoResponse | null;
}

class SubmissionProjectResponse {
  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  repoUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  readmeUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  adminComment: string | null;

  @ApiProperty({ type: Number, nullable: true })
  nowHackatimeHours: number | null;

  @ApiProperty({ type: [String] })
  nowHackatimeProjects: string[];

  @ApiProperty({ type: String, nullable: true })
  joeProjectId: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  joeFraudPassed: boolean | null;

  /** Robert's fraud review result, or null when it reviewed the ship before December 2026. */
  @ApiProperty({
    type: String,
    nullable: true,
    enum: [...FRAUD_REVIEW_RESULTS],
  })
  joeReviewResult: string | null;

  /** Robert's 1-10 score, on ships reviewed before it stopped giving one. */
  @ApiProperty({ type: Number, nullable: true })
  joeTrustScore: number | null;

  @ApiProperty({ type: String, nullable: true })
  joeJustification: string | null;

  @ApiProperty({ type: ScopedUserResponse })
  user: ScopedUserResponse;
}

export class TimelineEntryResponse {
  @ApiProperty({
    enum: [
      'submitted',
      'resubmitted',
      'approved',
      'rejected',
      'sent_to_admin',
      'returned_to_queue',
      'tier2_approved',
      'tier2_rejected',
    ],
  })
  type: string;

  @ApiPropertyOptional({ type: Number, nullable: true })
  hours?: number | null;

  @ApiPropertyOptional()
  reviewerName?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  userFeedback?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  hoursJustification?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  approvedHours?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  submittedHours?: number | null;

  /** Escalation note on 'sent_to_admin' entries; tier 2 note on tier 2 entries. */
  @ApiPropertyOptional({ type: String, nullable: true })
  note?: string | null;

  @ApiProperty()
  timestamp: Date;
}

export class ProjectSubmissionSummary {
  @ApiProperty()
  submissionId: number;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected'] })
  approvalStatus: string;

  @ApiProperty({ type: Boolean, nullable: true })
  reviewPassed: boolean | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  @ApiProperty({ type: Number, nullable: true })
  hackatimeHours: number | null;

  @ApiProperty({ type: Number, nullable: true })
  approvedHours: number | null;

  // Hours the reviewer took off by hand on top of the automatic AI reduction.
  // A later reship carries this forward so the deduction isn't undone.
  @ApiProperty()
  manualReduction: number;
}

/** Where a ship is in tier 2, the last check before payout. */
export class Tier2StatusResponse {
  /** Reviewer and Robert passed it; it waits on a tier 2 decision. */
  @ApiProperty()
  awaiting: boolean;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  reviewedByName: string | null;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  /** The tier 1 reviewer's hours, kept when tier 2 paid a different figure. */
  @ApiProperty({ type: Number, nullable: true })
  reviewerApprovedHours: number | null;
}

export class SubmissionDetailResponse {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  approvalStatus: string;

  @ApiProperty({ type: String, nullable: true })
  airtableRecId: string | null;

  @ApiProperty({ type: Boolean, nullable: true })
  reviewPassed: boolean | null;

  // True when fraud failed and the submission was silently rejected
  // (user-facing responses still see this as 'pending'; reviewers see the truth).
  @ApiProperty()
  silentReject: boolean;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  finalizedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  @ApiProperty({ type: Number, nullable: true })
  approvedHours: number | null;

  @ApiProperty({ type: Number, nullable: true })
  hackatimeHours: number | null;

  // AI hours snapshot + reduction toggle recorded when the submission was
  // last reviewed. Lets the verdict panel restore what the reviewer chose.
  @ApiProperty({ type: Number, nullable: true })
  aiHours: number | null;

  @ApiProperty({ type: Boolean, nullable: true })
  aiReductionApplied: boolean | null;

  @ApiProperty({ type: String, nullable: true })
  userFeedback: string | null;

  @ApiProperty({ type: String, nullable: true })
  reviewerAnalysis: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Note the shipper left for the reviewer',
  })
  noteForReviewer: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  repoUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: SubmissionProjectResponse })
  project: SubmissionProjectResponse;

  @ApiProperty({ type: [TimelineEntryResponse] })
  timeline: TimelineEntryResponse[];

  @ApiProperty({ type: [ProjectSubmissionSummary] })
  submissions: ProjectSubmissionSummary[];

  @ApiProperty({ type: ClaimInfoResponse, nullable: true })
  claim: ClaimInfoResponse | null;

  @ApiProperty({ type: SentToAdminInfoResponse, nullable: true })
  sentToAdmin: SentToAdminInfoResponse | null;

  /** Null when the ship hasn't reached tier 2. */
  @ApiProperty({ type: Tier2StatusResponse, nullable: true })
  tier2: Tier2StatusResponse | null;

  @ApiProperty({
    description:
      "The submitter's spendable shop balance in hours (approved hours minus non-refunded purchases), computed at request time.",
  })
  userBalance: number;
}

export class SendToAdminResultResponse {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  submissionId: number;
}

export class ReviewResultResponse {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  status: string;
}

export class ProjectDetailsResponse {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: String, nullable: true })
  screenshotUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  playableUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  repoUrl: string | null;
}

export class NoteResponse {
  @ApiProperty()
  content: string;
}

export class ChecklistResponse {
  @ApiProperty({ type: [Number] })
  checkedItems: number[];
}

export class PastReviewEntry {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  /** Joe fraud-review project id, so a pasted Joe link resolves in search. */
  @ApiProperty({ type: String, nullable: true })
  joeProjectId: string | null;

  @ApiProperty({ type: String, nullable: true })
  reviewerId: string | null;

  @ApiProperty()
  reviewerName: string;

  /** Reconciled outcome across reviewer + fraud gates. */
  @ApiProperty({ enum: ['pending', 'approved', 'rejected'] })
  approvalStatus: string;

  /** Reviewer's own decision (pre-fraud reconciliation). */
  @ApiProperty({ type: Boolean, nullable: true })
  reviewPassed: boolean | null;

  @ApiProperty({ type: Number, nullable: true })
  approvedHours: number | null;

  @ApiProperty({ type: Number, nullable: true })
  hackatimeHours: number | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  @ApiProperty({ type: ScopedUserResponse })
  user: ScopedUserResponse;
}

export class PastReviewsResponse {
  @ApiProperty()
  currentReviewerId: number;

  @ApiProperty({ type: [PastReviewEntry] })
  reviews: PastReviewEntry[];
}

export class FraudRejectedEntry {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  /** Joe fraud-review project id, so a pasted Joe link resolves in search. */
  @ApiProperty({ type: String, nullable: true })
  joeProjectId: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  finalizedAt: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: ScopedUserResponse })
  user: ScopedUserResponse;
}

class LeaderboardEntry {
  @ApiProperty()
  reviewerId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  count: number;
}

class LeaderboardBreakdown {
  @ApiProperty({ type: [LeaderboardEntry] })
  allTime: LeaderboardEntry[];

  @ApiProperty({ type: [LeaderboardEntry] })
  week: LeaderboardEntry[];

  @ApiProperty({ type: [LeaderboardEntry] })
  day: LeaderboardEntry[];
}

class GeneralStats {
  @ApiProperty({ type: Number, nullable: true })
  longestWaitLast30Days: number | null;

  @ApiProperty({ type: Number, nullable: true })
  avgReviewTimeLast30Days: number | null;

  @ApiProperty({ type: Number, nullable: true })
  medianReviewTimeLast30Days: number | null;

  @ApiProperty({ type: Number, nullable: true })
  longestCurrentWait: number | null;

  @ApiProperty()
  reviewsLast30Days: number;
}

class HoursStats {
  @ApiProperty()
  trackedHours: number;

  @ApiProperty()
  unshippedHours: number;

  @ApiProperty()
  shippedHours: number;

  @ApiProperty()
  hoursInReview: number;

  @ApiProperty()
  approvedHours: number;

  @ApiProperty()
  rejectedHours: number;

  @ApiProperty()
  weightedGrants: number;
}

class HoursDistributionEntry {
  @ApiProperty()
  bucket: string;

  @ApiProperty()
  count: number;
}

class HoursDistribution {
  @ApiProperty({ type: [HoursDistributionEntry] })
  unshipped: HoursDistributionEntry[];

  @ApiProperty({ type: [HoursDistributionEntry] })
  shipped: HoursDistributionEntry[];

  @ApiProperty({ type: [HoursDistributionEntry] })
  approved: HoursDistributionEntry[];
}

export class UserHoursDistributionResponse {
  @ApiProperty({ type: [HoursDistributionEntry] })
  tracked: HoursDistributionEntry[];

  @ApiProperty({ type: [HoursDistributionEntry] })
  submitted: HoursDistributionEntry[];

  @ApiProperty({ type: [HoursDistributionEntry] })
  submittedExcludingRejected: HoursDistributionEntry[];

  @ApiProperty({ type: [HoursDistributionEntry] })
  approved: HoursDistributionEntry[];
}

class ReviewTimings {
  @ApiProperty({ type: Number, nullable: true })
  medianReviewTimeThisWeek: number | null;

  @ApiProperty({ type: Number, nullable: true })
  medianFraudCheckTimeThisWeek: number | null;

  @ApiProperty({ type: Number, nullable: true })
  lastProjectReviewTime: number | null;

  @ApiProperty({ type: Number, nullable: true })
  lastProjectFraudCheckTime: number | null;
}

class FraudRow {
  @ApiProperty()
  fraudPassed: number;

  @ApiProperty()
  fraudFailed: number;

  @ApiProperty()
  fraudPending: number;
}

class FunnelMatrix {
  @ApiProperty({ type: FraudRow })
  reviewApproved: FraudRow;

  @ApiProperty({ type: FraudRow })
  reviewRejected: FraudRow;

  @ApiProperty({ type: FraudRow })
  reviewPending: FraudRow;
}

class ReviewProjects {
  @ApiProperty()
  shipped: number;

  @ApiProperty()
  fraudChecked: number;

  @ApiProperty()
  fraudQueue: number;

  @ApiProperty()
  reviewQueue: number;

  @ApiProperty()
  awaitingFraud: number;

  /** Reviewer and fraud passed; waiting on the tier 2 check before payout. */
  @ApiProperty()
  awaitingTier2: number;

  @ApiProperty()
  fraudTeamDeliberation: number;

  @ApiProperty()
  reviewed: number;

  @ApiProperty()
  approved: number;

  @ApiProperty()
  shippedThisWeek: number;

  @ApiProperty()
  fraudCheckedThisWeek: number;

  @ApiProperty()
  reviewedThisWeek: number;

  @ApiProperty({ type: FunnelMatrix })
  funnelMatrix: FunnelMatrix;

  /** Same 3×3 shape as funnelMatrix, but summed shipped (hackatime) hours per cell. */
  @ApiProperty({ type: FunnelMatrix })
  funnelMatrixHours: FunnelMatrix;
}

class HistoricalDataPoint {
  @ApiProperty()
  date: string;

  @ApiProperty()
  value: number;
}

class ReviewHistorical {
  @ApiProperty({ type: [HistoricalDataPoint] })
  reviewsCompleted: HistoricalDataPoint[];

  @ApiProperty({ type: [HistoricalDataPoint] })
  projectsShipped: HistoricalDataPoint[];

  @ApiProperty({ type: [HistoricalDataPoint] })
  projectsFraudChecked: HistoricalDataPoint[];

  @ApiProperty({ type: [HistoricalDataPoint] })
  medianReviewTimeHours: HistoricalDataPoint[];

  @ApiProperty({ type: [HistoricalDataPoint] })
  medianFraudCheckTimeHours: HistoricalDataPoint[];
}

export class ReviewStatsResponse {
  @ApiProperty({ type: LeaderboardBreakdown })
  leaderboard: LeaderboardBreakdown;

  @ApiProperty({ type: GeneralStats })
  general: GeneralStats;

  @ApiProperty({ type: HoursStats })
  hours: HoursStats;

  @ApiProperty({ type: HoursDistribution })
  hoursDistribution: HoursDistribution;

  @ApiProperty({ type: UserHoursDistributionResponse })
  userHoursDistribution: UserHoursDistributionResponse;

  @ApiProperty({ type: ReviewTimings })
  reviewStats: ReviewTimings;

  @ApiProperty({ type: ReviewProjects })
  reviewProjects: ReviewProjects;

  @ApiProperty({ type: ReviewHistorical })
  historical: ReviewHistorical;
}

export class HackatimeProjectHours {
  @ApiProperty()
  name: string;

  @ApiProperty()
  hours: number;
}

export class ProjectHourBreakdownPerProject {
  @ApiProperty()
  name: string;

  @ApiProperty()
  hours: number;
}

export class ProjectHourBreakdownShipWindow {
  @ApiProperty()
  totalHours: number;

  @ApiProperty()
  aiHours: number;

  @ApiProperty()
  nonAiHours: number;

  @ApiProperty()
  startDate: string;

  // Exclusive end of the window — the exact submission instant, expressed
  // in UTC-12 (Hackatime's parser wants numeric offsets, not `Z`).
  @ApiProperty()
  endDate: string;
}

export class ProjectHourBreakdownResponse {
  @ApiProperty()
  totalHours: number;

  @ApiProperty()
  aiHours: number;

  @ApiProperty()
  nonAiHours: number;

  @ApiProperty({ type: [ProjectHourBreakdownPerProject] })
  perProject: ProjectHourBreakdownPerProject[];

  // Start of the Hackatime window the breakdown reflects (YYYY-MM-DD, UTC).
  // Comes from the user's `hackatimeStartDate` or the global
  // `HACKATIME_CUTOFF_DATE` fallback. End is implicitly "now".
  @ApiProperty()
  startDate: string;

  // Same split bounded by the submission instant (cutoff → createdAt,
  // exclusive end). null when the project has no submissions. This slice is
  // the one whose AI share matches the frozen hackatimeHours figure — the
  // all-time window keeps growing after ship and dilutes the ratio.
  @ApiProperty({ type: ProjectHourBreakdownShipWindow, nullable: true })
  ship: ProjectHourBreakdownShipWindow | null;
}

export class ManifestSubmissionResponse {
  @ApiProperty()
  submissionId: string;

  @ApiProperty({ type: String, nullable: true })
  ysws: string | null;

  @ApiProperty({ type: String, nullable: true })
  yswsName: string | null;

  @ApiProperty({ enum: ['draft', 'shipped'] })
  shipStatus: 'draft' | 'shipped';

  @ApiProperty({ type: Number, nullable: true })
  hoursShipped: number | null;

  @ApiProperty({ type: String, nullable: true })
  airtableRecord: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  approvedAt: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  shippedAt: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

export class ManifestProjectResponse {
  @ApiProperty()
  projectId: string;

  @ApiProperty({ format: 'uri' })
  codeUrl: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;

  @ApiProperty({ type: [ManifestSubmissionResponse] })
  submissions: ManifestSubmissionResponse[];

  @ApiPropertyOptional()
  warning?: string;
}

export class ManifestLookupResponse {
  @ApiProperty({ type: String, nullable: true })
  codeUrl: string | null;

  @ApiProperty({ type: ManifestProjectResponse, nullable: true })
  manifest: ManifestProjectResponse | null;

  @ApiProperty({
    type: [ManifestSubmissionResponse],
    description:
      'Other Ships/YSWS entries by the same user (matched by Slack ID).',
  })
  userSubmissions: ManifestSubmissionResponse[];
}

/** How a ship's payout is worked out (see submission-approval/payout.ts). */
export class Tier2PayoutResponse {
  /** The tier 1 reviewer's cumulative approved hours. */
  @ApiProperty()
  reviewerApprovedHours: number;

  /** Cumulative hours paid at the project's last approved ship (0 if none). */
  @ApiProperty()
  priorPaidHours: number;

  /** Hackatime hours tracked since the last approved ship: what the cap is built on. */
  @ApiProperty({ type: Number, nullable: true })
  trackedHours: number | null;

  /** Robert's own count of the same time, for comparison. Doesn't cap anything. */
  @ApiProperty({ type: Number, nullable: true })
  creditedHours: number | null;

  /** Hours the fraud reviewer asked to remove (`deflateHours`). */
  @ApiProperty({ type: Number, nullable: true })
  deflateHours: number | null;

  /** Tracked minus deflate. */
  @ApiProperty({ type: Number, nullable: true })
  verifiedThisShip: number | null;

  /** Most the project can be paid in total; null when the Hackatime hours are unknown. */
  @ApiProperty({ type: Number, nullable: true })
  capHours: number | null;

  /** Cumulative hours paid if tier 2 approves as is. */
  @ApiProperty()
  payableHours: number;

  /** Reviewer-approved hours over the cap, which aren't paid. */
  @ApiProperty()
  heldBackHours: number;

  /** What this ship adds to the user's balance at payableHours. */
  @ApiProperty()
  newHoursThisShip: number;
}

export class Tier2QueueItemResponse {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty()
  projectType: string;

  @ApiProperty()
  userName: string;

  @ApiProperty({ type: String, nullable: true })
  reviewerName: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  fraudReviewedAt: Date | null;

  /** Robert's fraud review result. */
  @ApiProperty({
    type: String,
    nullable: true,
    enum: [...FRAUD_REVIEW_RESULTS],
  })
  reviewResult: string | null;

  /** Hackatime hours snapshotted when the user shipped (cumulative). */
  @ApiProperty({ type: Number, nullable: true })
  hackatimeHours: number | null;

  @ApiProperty({ type: Tier2PayoutResponse })
  payout: Tier2PayoutResponse;

  /** The viewer approved this ship at tier 1 (they may do its tier 2 too). */
  @ApiProperty()
  reviewedByYou: boolean;

  /** When it started waiting on tier 2. */
  @ApiProperty({ format: 'date-time' })
  waitingSince: Date;

  /** Reasons to look closer (e.g. a deduction only written in Robert's note). */
  @ApiProperty({ type: [String] })
  warnings: string[];
}

export class Tier2ShippedHoursResponse {
  /** Hackatime hours snapshotted at ship time (cumulative for the project). */
  @ApiProperty({ type: Number, nullable: true })
  trackedHours: number | null;

  /** The same snapshot at the last approved ship. */
  @ApiProperty({ type: Number, nullable: true })
  priorTrackedHours: number | null;

  /** Tracked hours added since the last approved ship. */
  @ApiProperty({ type: Number, nullable: true })
  newTrackedHours: number | null;
}

export class Tier2RobertResponse {
  @ApiProperty({ type: String, nullable: true })
  projectId: string | null;

  /** Robert's fraud review result. */
  @ApiProperty({
    type: String,
    nullable: true,
    enum: [...FRAUD_REVIEW_RESULTS],
  })
  reviewResult: string | null;

  /** The fraud reviewer's note plus review fields. */
  @ApiProperty({ type: String, nullable: true })
  justification: string | null;

  @ApiProperty({ type: Number, nullable: true })
  creditedHours: number | null;

  @ApiProperty({ type: Number, nullable: true })
  deflateHours: number | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  /** An outcome already recorded in Robert (normally Taiyaki records it after payout). */
  @ApiProperty({ type: String, nullable: true })
  outcomeStatus: string | null;

  @ApiProperty({ type: String, nullable: true })
  outcomeReason: string | null;
}

export class Tier2ReviewerResponse {
  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'date-time' })
  reviewedAt: Date | null;

  /** What the user is told. */
  @ApiProperty({ type: String, nullable: true })
  userFeedback: string | null;
}

export class Tier2AirtableFieldResponse {
  @ApiProperty()
  field: string;

  @ApiProperty()
  value: string;

  /** Hidden from tier 2 reviewers who aren't admins (email, birthday, address). */
  @ApiProperty()
  masked: boolean;
}

export class Tier2DetailResponse {
  @ApiProperty()
  submissionId: number;

  @ApiProperty()
  projectId: number;

  @ApiProperty()
  projectTitle: string;

  @ApiProperty({ type: Tier2PayoutResponse })
  payout: Tier2PayoutResponse;

  @ApiProperty({ type: Tier2ShippedHoursResponse })
  shipped: Tier2ShippedHoursResponse;

  @ApiProperty({ type: Tier2RobertResponse })
  robert: Tier2RobertResponse;

  @ApiProperty({ type: Tier2ReviewerResponse })
  reviewer: Tier2ReviewerResponse;

  /** The full justification Airtable gets if tier 2 approves as is. */
  @ApiProperty()
  justificationPreview: string;

  /** Lines an edited justification must keep (each with text after it). */
  @ApiProperty({ type: [String] })
  requiredJustificationLines: string[];

  /** The Airtable Approved Projects record, field by field. */
  @ApiProperty({ type: [Tier2AirtableFieldResponse] })
  airtablePreview: Tier2AirtableFieldResponse[];

  @ApiProperty({ type: [String] })
  warnings: string[];

  @ApiProperty()
  reviewedByYou: boolean;

  /** Admins may pay more than the cap, with a note. */
  @ApiProperty()
  canExceedCap: boolean;
}

export class Tier2PreviewResponse {
  /** The justification generated for the given hours and note. */
  @ApiProperty()
  justification: string;
}

export class Tier2ResultResponse {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  submissionId: number;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected'] })
  approvalStatus: 'pending' | 'approved' | 'rejected';

  @ApiProperty({ type: Number, nullable: true })
  approvedHours: number | null;
}
