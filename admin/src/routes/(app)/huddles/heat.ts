/** "3h 25m", "45m", "0m". */
export function formatDuration(seconds: number): string {
	const totalMinutes = Math.floor(seconds / 60);
	const h = Math.floor(totalMinutes / 60);
	const m = totalMinutes % 60;
	if (h === 0) return `${m}m`;
	return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Cell fill for `seconds` on a 0–4 scale relative to `max`. */
export function heatColor(seconds: number, max: number): string {
	if (seconds <= 0 || max <= 0) return 'var(--color-ds-surface2)';
	const level = Math.min(4, Math.max(1, Math.ceil((4 * seconds) / max)));
	const pct = [0, 30, 55, 78, 100][level];
	return `color-mix(in srgb, var(--color-ds-green) ${pct}%, var(--color-ds-surface2))`;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
