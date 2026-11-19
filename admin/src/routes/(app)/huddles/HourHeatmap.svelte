<script lang="ts">
	import { formatDuration, heatColor, WEEKDAYS } from './heat.ts';

	// [weekday, 0 = Monday][hour 0–23] seconds, Eastern time.
	let { grid }: { grid: number[][] } = $props();

	const max = $derived(Math.max(0, ...grid.flat()));

	function hourLabel(h: number): string {
		if (h === 0) return '12a';
		if (h === 12) return '12p';
		return h < 12 ? `${h}a` : `${h - 12}p`;
	}
</script>

<div class="overflow-x-auto pb-1">
	<table class="border-separate border-spacing-[3px]">
		<thead>
			<tr>
				<th></th>
				{#each Array(24) as _, h (h)}
					<th class="w-5 text-[10px] font-normal text-ds-text-tertiary">
						{h % 3 === 0 ? hourLabel(h) : ''}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each grid as row, d (d)}
				<tr>
					<th class="pr-1 text-left text-[10px] font-normal text-ds-text-tertiary">{WEEKDAYS[d]}</th>
					{#each row as seconds, h (h)}
						<td
							class="h-5 w-5 rounded-[3px]"
							style:background={heatColor(seconds, max)}
							title="{WEEKDAYS[d]} {hourLabel(h)}: {formatDuration(seconds)}"
						></td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
	<p class="mt-1 text-[11px] text-ds-text-tertiary">Eastern time</p>
</div>
