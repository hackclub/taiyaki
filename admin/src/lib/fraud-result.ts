// What Robert's fraud review concluded (`joeReviewResult`). Ships reviewed before
// December 2026 have a 1-10 score (`joeTrustScore`) instead: Robert no longer
// gives scores.
const RESULT_LABELS: Record<string, string> = {
	pass: 'Pass',
	pass_with_deduction: 'Pass with deduction',
	fraud: 'Fraud',
	could_not_review: "Couldn't review",
};

/** Robert's result in words, the old score for older ships, or null before any review. */
export function fraudResultLabel(
	result: string | null | undefined,
	oldScore?: number | null,
): string | null {
	if (result) return RESULT_LABELS[result] ?? result;
	return oldScore != null ? `Score ${oldScore}/10` : null;
}

/**
 * Where a ship stands at the fraud gate. A ship the Fraud Squad couldn't review
 * goes on to tier 2 like a pass, but nobody cleared it, so it's never called one.
 */
export function fraudGate(
	passed: boolean | null | undefined,
	result: string | null | undefined,
): 'passed' | 'unreviewed' | 'failed' | 'pending' {
	if (passed === false) return 'failed';
	if (passed !== true) return 'pending';
	return result === 'could_not_review' ? 'unreviewed' : 'passed';
}
