/**
 * What a ship pays out: never more than Hackatime tracked for it, minus what
 * the fraud reviewer deducted.
 *
 * Hours are cumulative per project, like Submission.approvedHours: the paid
 * figure overwrites Project.approvedHours (the user's balance), and Airtable
 * gets the difference over the last approved ship.
 *
 *   verifiedThisShip = max(0, tracked − deflate)
 *   cap              = priorPaid + verifiedThisShip
 *   payable          = min(reviewerApproved, cap)
 *
 * `tracked` is Hackatime's hours, which is what the user sees. Robert's own
 * count (`creditedHours`) covers the same heartbeats but adds them up
 * differently (a gap over 5 minutes counts nothing, where Hackatime counts 2
 * minutes), so it usually comes out lower. It's only shown for comparison.
 */

export interface PayoutInput {
  /** The tier 1 reviewer's cumulative approved hours for the project. */
  reviewerApprovedHours: number;
  /** Cumulative hours paid at the last approved ship (0 on a first ship). */
  priorPaidHours: number;
  /** Hackatime hours tracked since the last approved ship, or null when unknown. */
  trackedHours: number | null;
  /** Robert's own count of the same time, or null when unknown. Never caps the payout. */
  creditedHours: number | null;
  /** Hours the fraud reviewer asked to remove (`deflateHours`), or null. */
  deflateHours: number | null;
}

export interface PayoutBreakdown extends PayoutInput {
  /** Tracked minus deflate, or null when the tracked hours are unknown. */
  verifiedThisShip: number | null;
  /** Most the project can be paid in total now, or null when uncapped. */
  capHours: number | null;
  /** Cumulative hours tier 2 approves by default. */
  payableHours: number;
  /** Reviewer-approved hours over the cap, which aren't paid. */
  heldBackHours: number;
  /** Hours this ship adds to the balance at the default figure. */
  newHoursThisShip: number;
}

/** Floating-point slack when comparing hour figures. */
export const HOURS_EPSILON = 0.005;

/** Robert's count is worth a closer look when it's this far under Hackatime's. */
const COUNT_GAP_MIN_HOURS = 1;
const COUNT_GAP_MIN_SHARE = 0.15;

export function roundHours(hours: number): number {
  return Math.round(hours * 100) / 100;
}

/**
 * Hackatime hours a ship adds over the last approved one, from the cumulative
 * figures saved when each was shipped. Null when this ship has none saved.
 */
export function newTrackedHours(
  trackedHours: number | null,
  priorTrackedHours: number | null,
): number | null {
  if (trackedHours == null) return null;
  return roundHours(Math.max(0, trackedHours - (priorTrackedHours ?? 0)));
}

/** Whether Robert counted far less time than Hackatime did for this ship. */
export function hasLargeCountGap(
  payout: Pick<PayoutInput, 'trackedHours' | 'creditedHours'>,
): boolean {
  if (payout.trackedHours == null || payout.creditedHours == null) return false;
  const gap = payout.trackedHours - payout.creditedHours;
  return (
    gap >= COUNT_GAP_MIN_HOURS &&
    gap >= payout.trackedHours * COUNT_GAP_MIN_SHARE
  );
}

export function computePayout(input: PayoutInput): PayoutBreakdown {
  const reviewer = Math.max(0, input.reviewerApprovedHours);
  const priorPaid = Math.max(0, input.priorPaidHours);
  const deflate = Math.max(0, input.deflateHours ?? 0);

  const verifiedThisShip =
    input.trackedHours == null
      ? null
      : roundHours(Math.max(0, input.trackedHours - deflate));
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
      ? `Hours can't go above ${payout.payableHours}h, the most this ship's Hackatime hours allow`
      : `Hours can't go above the ${payout.payableHours}h the reviewer approved`;
  }
  if (!opts.note?.trim()) {
    return 'Add a note saying why this ship is paid more than its Hackatime hours allow';
  }
  return null;
}
