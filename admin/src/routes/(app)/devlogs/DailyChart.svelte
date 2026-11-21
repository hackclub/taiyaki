<script lang="ts">
	type Day = { date: string; count: number };
	type Bar = { label: string; count: number; key: string };

	let { days }: { days: Day[] } = $props();

	// Past ~3 months a bar per day gets too thin to read or hover, so fold
	// into weeks.
	const WEEKLY_AFTER = 90;

	function fmt(date: string, opts: Intl.DateTimeFormatOptions): string {
		return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
	}

	const weekly = $derived(days.length > WEEKLY_AFTER);

	const bars = $derived.by<Bar[]>(() => {
		if (!weekly) {
			return days.map((d) => ({
				key: d.date,
				count: d.count,
				label: fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' }),
			}));
		}
		const out: Bar[] = [];
		for (let i = 0; i < days.length; i += 7) {
			const week = days.slice(i, i + 7);
			out.push({
				key: week[0].date,
				count: week.reduce((sum, d) => sum + d.count, 0),
				label: `Week of ${fmt(week[0].date, { month: 'short', day: 'numeric', year: 'numeric' })}`,
			});
		}
		return out;
	});

	const max = $derived(Math.max(0, ...bars.map((b) => b.count)));
	const peak = $derived(bars.length ? bars.reduce((a, b) => (b.count > a.count ? b : a)) : null);

	let hovered = $state<number | null>(null);
	const hoveredBar = $derived(hovered === null ? null : bars[hovered]);

	// A handful of evenly spaced date labels under the axis.
	const tickEvery = $derived(Math.max(1, Math.ceil(bars.length / 6)));
</script>

{#if bars.length === 0}
	<p class="py-8 text-center text-sm text-ds-text-secondary">No devlogs in this window.</p>
{:else}
	<div class="relative">
		<div class="mb-2 flex items-baseline justify-between gap-3 text-xs text-ds-text-secondary">
			<span>{weekly ? 'Per week' : 'Per day'} · Eastern time</span>
			{#if hoveredBar}
				<span class="tabular-nums text-ds-text">
					{hoveredBar.label}: <strong>{hoveredBar.count}</strong>
					{hoveredBar.count === 1 ? 'devlog' : 'devlogs'}
				</span>
			{:else if peak && peak.count > 0}
				<span class="tabular-nums">Busiest: {peak.label} ({peak.count})</span>
			{/if}
		</div>

		<div class="flex h-40 items-end border-b border-ds-border {bars.length > 60 ? 'gap-px' : 'gap-[2px]'}" role="list" onmouseleave={() => (hovered = null)}>
			{#each bars as bar, i (bar.key)}
				<!-- The hit target is the full column, not just the bar. -->
				<div
					role="listitem"
					class="flex h-full min-w-0 flex-1 items-end"
					aria-label="{bar.label}: {bar.count} devlogs"
					onmouseenter={() => (hovered = i)}
				>
					<div
						class="w-full rounded-t-[4px] transition-colors {hovered === i ? 'bg-ds-accent' : 'bg-ds-accent/60'}"
						style="height: {bar.count > 0 && max > 0 ? Math.max(2, (bar.count / max) * 100) : 0}%"
					></div>
				</div>
			{/each}
		</div>

		<div class="mt-1 flex text-[10px] text-ds-text-tertiary">
			{#each bars as bar, i (bar.key)}
				<div class="min-w-0 flex-1 overflow-visible whitespace-nowrap">
					{#if i % tickEvery === 0}
						{fmt(bar.key, { month: 'short', day: 'numeric' })}
					{/if}
				</div>
			{/each}
		</div>
	</div>
{/if}
