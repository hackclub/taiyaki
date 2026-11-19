<script lang="ts">
	import { formatDuration, heatColor, WEEKDAYS } from './heat.ts';

	type Day = { date: string; seconds: number };
	let { days }: { days: Day[] } = $props();

	// Columns are weeks (Mon → Sun), like a GitHub contribution graph. The first
	// column is padded so each row stays one weekday.
	const weeks = $derived.by(() => {
		if (days.length === 0) return [] as (Day | null)[][];
		const first = new Date(`${days[0].date}T12:00:00Z`);
		const pad = (first.getUTCDay() + 6) % 7;
		const cells: (Day | null)[] = [...Array(pad).fill(null), ...days];
		const out: (Day | null)[][] = [];
		for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
		return out;
	});

	const max = $derived(Math.max(0, ...days.map((d) => d.seconds)));

	function monthLabel(week: (Day | null)[], i: number): string {
		const day = week.find((d) => d !== null);
		if (!day) return '';
		const date = new Date(`${day.date}T12:00:00Z`);
		const prev = i > 0 ? weeks[i - 1].find((d) => d !== null) : null;
		const prevMonth = prev ? new Date(`${prev.date}T12:00:00Z`).getUTCMonth() : -1;
		return date.getUTCMonth() !== prevMonth
			? date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
			: '';
	}

	function label(day: Day): string {
		const date = new Date(`${day.date}T12:00:00Z`).toLocaleDateString('en-US', {
			weekday: 'short',
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			timeZone: 'UTC',
		});
		return `${date}: ${formatDuration(day.seconds)}`;
	}
</script>

{#if days.length === 0}
	<p class="text-sm text-ds-text-secondary">No huddle time yet.</p>
{:else}
	<div class="overflow-x-auto pb-1">
		<div class="inline-flex gap-[3px]">
			<div class="mr-1 flex flex-col gap-[3px] pt-4 text-[10px] text-ds-text-tertiary">
				{#each WEEKDAYS as wd, i (wd)}
					<span class="h-3 leading-3">{i % 2 === 0 ? wd : ''}</span>
				{/each}
			</div>
			{#each weeks as week, i (i)}
				<div class="flex flex-col gap-[3px]">
					<span class="h-3 whitespace-nowrap text-[10px] leading-3 text-ds-text-tertiary">
						{monthLabel(week, i)}
					</span>
					{#each week as day, j (j)}
						{#if day}
							<div
								class="size-3 rounded-[3px]"
								style:background={heatColor(day.seconds, max)}
								title={label(day)}
							></div>
						{:else}
							<div class="size-3"></div>
						{/if}
					{/each}
				</div>
			{/each}
		</div>
	</div>
{/if}
