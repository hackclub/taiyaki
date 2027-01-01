// When Taiyaki (the trip to Japan) starts, for the "Taiyaki is in N weeks"
// line in the welcome tour: 28 January 2027, midnight in the viewer's own
// timezone. Set to null and the tour says it's coming up soon instead.
export const TAIYAKI_START: Date | null = new Date(2027, 0, 28);

// Whole weeks until Taiyaki starts, rounded up, or null when the date isn't
// set or has passed.
export function weeksUntilTaiyaki(now = new Date()): number | null {
	if (!TAIYAKI_START) return null;
	const ms = TAIYAKI_START.getTime() - now.getTime();
	if (ms <= 0) return null;
	return Math.ceil(ms / (7 * 24 * 60 * 60 * 1000));
}
