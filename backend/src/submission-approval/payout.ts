/**
 * What a ship pays out: never more than Robert (the fraud review) verified.
 *
 * Hours are cumulative per project, like Submission.approvedHours: the paid
 * figure overwrites Project.approvedHours (the user's balance), and Airtable
 * gets the difference over the last approved ship.
 *
 *   verifiedThisShip = max(0, credited − deflate)
 *   cap              = priorPaid + verifiedThisShip
 *   payable          = min(reviewerApproved, cap)
 *
 * Robert credits each ship only the time in its window (last approved ship →
 * this ship), so `cap` builds on what was actually paid before. Reviewer-
 * approved hours over the cap aren't lost: the next ship starts from the lower
 * paid figure, so they fit under its cap once Robert verifies enough new time.
 */

export interface PayoutInput {
  /** The tier 1 reviewer's cumulative approved hours for the project. */
  reviewerApprovedHours: number;
  /** Cumulative hours paid at the last approved ship (0 on a first ship). */
  priorPaidHours: number;
  /** Hours Robert credited for this ship's window, or null when unknown. */
  creditedHours: number | null;
  /** Hours the fraud reviewer asked to remove (`deflateHours`), or null. */
  deflateHours: number | null;
}

export interface PayoutBreakdown extends PayoutInput {
  /** Credited minus deflate, or null when Robert's hours are unknown. */
  verifiedThisShip: number | null;
  /** Most the project can be paid in total now, or null when uncapped. */
  capHours: number | null;
  /** Cumulative hours tier 2 approves by default. */
  payableHours: number;
  /** Reviewer-approved hours over the cap, not paid on this ship. */
  heldBackHours: number;
  /** Hours this ship adds to the balance at the default figure. */
  newHoursThisShip: number;
}

/** Floating-point slack when comparing hour figures. */
export const HOURS_EPSILON = 0.005;

export function roundHours(hours: number): number {
  return Math.round(hours * 100) / 100;
}

export function computePayout(input: PayoutInput): PayoutBreakdown {
  const reviewer = Math.max(0, input.reviewerApprovedHours);
  const priorPaid = Math.max(0, input.priorPaidHours);
  const deflate = Math.max(0, input.deflateHours ?? 0);

  const verifiedThisShip =
    input.creditedHours == null
      ? null
      : roundHours(Math.max(0, input.creditedHours - deflate));
  const capHours =
    verifiedThisShip == null ? null : roundHours(priorPaid + verifiedThisShip);
  const payableHours = roundHours(
    capHours == null ? reviewer : Math.min(reviewer, capHours),
  );

  return {
    ...input,
    verifiedThisShip,
    capHours,
    payableHours,
    heldBackHours: roundHours(Math.max(0, reviewer - payableHours)),
    newHoursThisShip: roundHours(Math.max(0, payableHours - priorPaid)),
  };
}

/**
 * Why a tier 2 hours figure isn't allowed, or null when it is. Everyone may
 * lower the payable figure; only an admin (`canExceedCap`) may go above it,
 * and then only with a note saying why.
 */
export function tier2HoursProblem(
  requestedHours: number,
  payout: PayoutBreakdown,
  opts: { canExceedCap: boolean; note?: string | null },
): string | null {
  if (!Number.isFinite(requestedHours) || requestedHours < 0) {
    return 'Hours must be zero or more';
  }
  if (requestedHours <= payout.payableHours + HOURS_EPSILON) return null;
  if (!opts.canExceedCap) {
    return payout.capHours != null &&
      payout.capHours < payout.reviewerApprovedHours
      ? `Hours can't go above the ${payout.payableHours}h Robert verified`
      : `Hours can't go above the ${payout.payableHours}h the reviewer approved`;
  }
  if (!opts.note?.trim()) {
    return 'Add a note saying why this ship is paid more than the verified hours';
  }
  return null;
}
