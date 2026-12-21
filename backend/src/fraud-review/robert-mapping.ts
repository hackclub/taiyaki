/**
 * Pure translation between Taiyaki's records and Robert's API shapes, kept
 * apart from FraudReviewService so it can be unit tested without Nest or
 * Prisma. API reference: https://telescreen.hackclub.com (Robert API docs).
 */

export type RobertState =
  /** In fraud review, or reviewed (`review` is set) and waiting for our outcome. */
  | 'awaiting_review'
  /** The Fraud Squad opened a case; nothing is decided until it closes. */
  | 'pending_rejection'
  | 'decided'
  | 'withdrawn';

/** What the fraud review concluded (`review.result`), stored in `Project.joeReviewResult`. */
export const FRAUD_REVIEW_RESULTS = [
  'pass',
  'pass_with_deduction',
  'fraud',
  /** Couldn't be checked the usual way. Not a fraud rejection: it's our call. */
  'could_not_review',
] as const;
export type FraudReviewResult = (typeof FRAUD_REVIEW_RESULTS)[number];

/** One project as Robert's list and read endpoints return it (fields Taiyaki uses). */
export interface RobertProject {
  id: string;
  externalId: string | null;
  name: string;
  state: RobertState;
  /** Seconds Robert credited inside the project's window (its own Hackatime count). */
  creditedSeconds?: number | null;
  /** Coding spans per Hackatime project inside the window (fields Taiyaki uses). */
  spans?: Array<{
    name: string;
    startedAt: string;
    endedAt: string;
  }> | null;
  review: {
    /** One of FRAUD_REVIEW_RESULTS, unless Robert adds a new one. */
    result: string | null;
    note: string | null;
    fields?: Record<string, unknown> | null;
    at: string;
  } | null;
  outcome: {
    status: 'approved' | 'rejected';
    reason: string | null;
    at: string;
  } | null;
}

export interface SubmitProjectPayload {
  name: string;
  kind: 'hackatime';
  codeUrl: string;
  demoUrl?: string;
  submitter: { slackId?: string; hackatimeId?: string };
  hackatimeProjects: string[];
  window: { start?: string; end: string };
  externalId: string;
}

export interface OutcomeDecision {
  status: 'approved' | 'rejected';
  reason?: string;
}

export interface FraudVerdict {
  passed: boolean;
  result: FraudReviewResult;
  justification: string | null;
  /** Hours Robert credited for the ship's window, or null when it didn't say. */
  creditedHours: number | null;
  /** Hours the fraud reviewer asked to remove (`deflateHours`), or null. */
  deflateHours: number | null;
  /** Per Hackatime project, the dates Robert saw time on; null when it sent no spans. */
  hackatimeRanges: HackatimeRange[] | null;
}

/**
 * When a Hackatime project had credited time in a ship's window (ISO
 * timestamps). A type, not an interface, so it can be stored as Prisma JSON.
 */
export type HackatimeRange = {
  name: string;
  start: string;
  end: string;
};

/**
 * The review field fraud reviewers fill in with hours to remove from Robert's
 * credited time. Set up as a number field in the Robert event's settings.
 */
export const DEFLATE_HOURS_FIELD = 'deflateHours';
export const MAX_HACKATIME_PROJECTS = 50;
export const MAX_OUTCOME_REASON_LENGTH = 2000;

/** `project-<projectId>-submission-<submissionId>[-<suffix>]`: one Robert project per ship. */
const EXTERNAL_ID_PATTERN = /^project-(\d+)-submission-(\d+)(?:-.+)?$/;

export function externalIdFor(
  projectId: number,
  submissionId: number,
  suffix?: string,
): string {
  const base = `project-${projectId}-submission-${submissionId}`;
  return suffix ? `${base}-${suffix}` : base;
}

export function parseSubmissionId(externalId: string | null): number | null {
  const match = externalId ? EXTERNAL_ID_PATTERN.exec(externalId) : null;
  return match ? Number(match[2]) : null;
}

export function httpUrlOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Robert's review note, plus any review fields the event asks for (such as
 * hours to deflate), as the one text block reviewers see in the dashboard.
 */
export function formatJustification(
  review: RobertProject['review'],
): string | null {
  if (!review) return null;
  const parts: string[] = [];
  const note = review.note?.trim();
  if (note) parts.push(note);
  const fields = Object.entries(review.fields ?? {}).filter(
    ([, value]) => value !== null && value !== undefined && value !== '',
  );
  if (fields.length > 0) {
    parts.push(
      fields
        .map(([key, value]) => {
          let shown: string;
          if (typeof value === 'boolean') shown = value ? 'yes' : 'no';
          else if (typeof value === 'number' || typeof value === 'string') {
            shown = String(value);
          } else shown = JSON.stringify(value);
          return `${key}: ${shown}`;
        })
        .join('\n'),
    );
  }
  return parts.length > 0 ? parts.join('\n\n') : null;
}

/**
 * A ship goes to Robert only once a Taiyaki reviewer has approved it and it is
 * still waiting on the fraud gate. Reviewers go first so the fraud team never
 * spends time on projects that are rejected for quality anyway.
 */
export function readyForFraudReview(submission: {
  approvalStatus: string;
  reviewPassed: boolean | null;
}): boolean {
  return (
    submission.approvalStatus === 'pending' && submission.reviewPassed === true
  );
}

/**
 * The Robert submission for a project's latest ship. Throws with a readable
 * reason when the project can't be sent (it goes into the audit log).
 */
export function buildSubmitPayload(
  project: {
    projectId: number;
    projectTitle: string;
    repoUrl: string | null;
    playableUrl: string | null;
    nowHackatimeProjects: string[];
    user: { hackatimeAccount: string | null; slackUserId: string | null };
  },
  latest: { submissionId: number; createdAt: Date },
  priorApproval: { createdAt: Date } | undefined,
  dedupSuffix?: string,
): SubmitProjectPayload {
  const codeUrl = httpUrlOrNull(project.repoUrl);
  if (!codeUrl) {
    throw new Error('Project has no valid http(s) repo URL for Robert');
  }

  const hackatimeProjects = [
    ...new Set(
      project.nowHackatimeProjects.map((name) => name.trim()).filter(Boolean),
    ),
  ].slice(0, MAX_HACKATIME_PROJECTS);
  if (hackatimeProjects.length === 0) {
    throw new Error(
      'Project has no linked Hackatime projects, so Robert cannot credit any time',
    );
  }

  // Robert matches on either; an email is not an identifier there.
  const submitter: SubmitProjectPayload['submitter'] = {};
  if (project.user.slackUserId) submitter.slackId = project.user.slackUserId;
  if (
    project.user.hackatimeAccount &&
    /^\d+$/.test(project.user.hackatimeAccount)
  ) {
    submitter.hackatimeId = project.user.hackatimeAccount;
  }
  if (!submitter.slackId && !submitter.hackatimeId) {
    throw new Error('Submitter has neither a Slack ID nor a Hackatime ID');
  }

  const demoUrl = httpUrlOrNull(project.playableUrl);
  return {
    name: project.projectTitle,
    kind: 'hackatime',
    codeUrl,
    ...(demoUrl ? { demoUrl } : {}),
    submitter,
    hackatimeProjects,
    // Credit only the time since the last approved ship. Without a window,
    // Robert credits a reship the whole event, repeating earlier ships' hours.
    window: {
      ...(priorApproval
        ? { start: priorApproval.createdAt.toISOString() }
        : {}),
      end: latest.createdAt.toISOString(),
    },
    externalId: externalIdFor(
      project.projectId,
      latest.submissionId,
      dedupSuffix,
    ),
  };
}

/** Hours from Robert's credited seconds, to 2 decimals; null when absent. */
export function creditedHoursFrom(
  creditedSeconds: number | null | undefined,
): number | null {
  if (
    typeof creditedSeconds !== 'number' ||
    !Number.isFinite(creditedSeconds)
  ) {
    return null;
  }
  return Math.round((Math.max(0, creditedSeconds) / 3600) * 100) / 100;
}

/**
 * The fraud reviewer's `deflateHours` review field: a number, or a numeric
 * string, of hours to remove. Anything else (missing, blank, negative, text)
 * counts as no deduction.
 */
export function deflateHoursFrom(
  fields: Record<string, unknown> | null | undefined,
): number | null {
  const raw = fields?.[DEFLATE_HOURS_FIELD];
  let value: number;
  if (typeof raw === 'number') value = raw;
  else if (typeof raw === 'string' && raw.trim() !== '') value = Number(raw);
  else return null;
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

/** Robert's review result, or null when there's no review or we don't know the value. */
export function reviewResultFrom(
  review: RobertProject['review'],
): FraudReviewResult | null {
  return FRAUD_REVIEW_RESULTS.find((r) => r === review?.result) ?? null;
}

/**
 * Whether Robert hasn't decided this project: it's still in fraud review, or
 * the Fraud Squad opened a case about it. A decided project comes back here
 * when the Fraud Squad reverts its decision.
 */
export function isUndecided(robertProject: RobertProject): boolean {
  return (
    robertProject.state === 'pending_rejection' ||
    (robertProject.state === 'awaiting_review' && !robertProject.review)
  );
}

/** Whether Robert has reviewed this project and is waiting for our outcome. */
export function isAwaitingOutcome(robertProject: RobertProject): boolean {
  return (
    robertProject.state === 'awaiting_review' &&
    !robertProject.outcome &&
    verdictFrom(robertProject) !== null
  );
}

/**
 * Our fraud gate from a Robert project, or null when there's no decision to
 * act on. Only a named result counts: an unknown state or result is neither a
 * pass (it would reach payout) nor a rejection (which the user never sees).
 *
 * `could_not_review` passes the gate because Robert leaves that decision to
 * us. Tier 2 is warned that nobody cleared the ship for fraud.
 */
export function verdictFrom(robertProject: RobertProject): FraudVerdict | null {
  const { state, review } = robertProject;
  if (state !== 'awaiting_review' && state !== 'decided') return null;
  const result = reviewResultFrom(review);
  if (!result) return null;
  // A fraud rejection is always `decided`; before that it is not final.
  if (result === 'fraud' && state !== 'decided') return null;
  return {
    passed: result !== 'fraud',
    result,
    justification: formatJustification(robertProject.review),
    creditedHours: creditedHoursFrom(robertProject.creditedSeconds),
    deflateHours: deflateHoursFrom(robertProject.review?.fields),
    hackatimeRanges: hackatimeRangesFrom(robertProject.spans),
  };
}

/**
 * Stored Hackatime ranges (JSON from the database) as a list, or null when
 * absent or not in the expected shape. Postgres JSONB may reorder keys, so
 * compare and read ranges through this rather than the raw JSON.
 */
export function readHackatimeRanges(value: unknown): HackatimeRange[] | null {
  if (!Array.isArray(value)) return null;
  const ranges: HackatimeRange[] = [];
  for (const item of value) {
    const { name, start, end } = (item ?? {}) as Record<string, unknown>;
    if (
      typeof name === 'string' &&
      typeof start === 'string' &&
      typeof end === 'string'
    ) {
      ranges.push({ name, start, end });
    }
  }
  return ranges;
}

/** Whether stored ranges match a fresh set from Robert. */
export function sameHackatimeRanges(
  stored: unknown,
  fresh: HackatimeRange[] | null,
): boolean {
  const a = readHackatimeRanges(stored);
  if (a === null || fresh === null) return a === fresh;
  return (
    a.length === fresh.length &&
    a.every(
      (r, i) =>
        r.name === fresh[i].name &&
        r.start === fresh[i].start &&
        r.end === fresh[i].end,
    )
  );
}

/**
 * One date range per Hackatime project from Robert's spans: the earliest
 * start and latest end it saw for that project. Spans with unreadable dates
 * are skipped. Null when Robert sent no spans list at all.
 */
export function hackatimeRangesFrom(
  spans: RobertProject['spans'],
): HackatimeRange[] | null {
  if (!Array.isArray(spans)) return null;
  const byName = new Map<string, { start: number; end: number }>();
  for (const span of spans) {
    const name = typeof span?.name === 'string' ? span.name.trim() : '';
    const start = Date.parse(span?.startedAt);
    const end = Date.parse(span?.endedAt);
    if (!name || Number.isNaN(start) || Number.isNaN(end)) continue;
    const seen = byName.get(name);
    byName.set(name, {
      start: Math.min(start, end, seen?.start ?? Infinity),
      end: Math.max(start, end, seen?.end ?? -Infinity),
    });
  }
  return [...byName.entries()]
    .map(([name, { start, end }]) => ({
      name,
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * What to record in Robert for a ship our reviewers have finished with, or
 * null while it's still open. A silent fraud reject never reaches here: Robert
 * only accepts an outcome on a project that passed fraud review.
 */
export function outcomeFor(submission: {
  approvalStatus: string;
  reviewPassed: boolean | null;
  hoursJustification: string | null;
}): OutcomeDecision | null {
  if (submission.approvalStatus === 'approved') {
    return { status: 'approved' };
  }
  if (
    submission.approvalStatus === 'rejected' &&
    submission.reviewPassed === false
  ) {
    const reason =
      submission.hoursJustification?.trim() || 'Rejected by a Taiyaki reviewer';
    return {
      status: 'rejected',
      reason: reason.slice(0, MAX_OUTCOME_REASON_LENGTH),
    };
  }
  return null;
}
