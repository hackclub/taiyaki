<script lang="ts">
	// The jam's countdown in four boxes, in the crew's mode colour: how long
	// is left until `until`, a midnight in New York. Calls onover once it's
	// run out.
	let { until, label, onover }: { until: string; label: string; onover: () => void } = $props();

	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// a few seconds late, and not all at once for everyone watching it
	const over = $derived(now >= Date.parse(until));
	$effect(() => {
		if (!over) return;
		const timer = setTimeout(onover, 1000 + Math.random() * 6000);
		return () => clearTimeout(timer);
	});

	const units = $derived.by(() => {
		const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
		return [
			{ value: Math.floor(s / 86400), unit: 'days' },
			{ value: Math.floor(s / 3600) % 24, unit: 'hrs' },
			{ value: Math.floor(s / 60) % 60, unit: 'mins' },
			{ value: s % 60, unit: 'secs' },
		];
	});
</script>

<div class="countdown">
	<p class="label">{label}</p>
	<div class="units" role="timer" aria-label={label}>
		{#each units as { value, unit } (unit)}
			<div class="unit">
				<span class="num">{String(value).padStart(2, '0')}</span>
				<span class="unit-name">{unit}</span>
			</div>
		{/each}
	</div>
	<p class="zone">until midnight, New York time</p>
</div>

<style>
	.countdown {
		text-align: center;
	}

	.countdown .label {
		margin: 0 0 clamp(8px, 1vw, 12px);
		font-size: clamp(22px, 2.3vw, 30px);
		line-height: 1.2;
	}

	.countdown .zone {
		margin: 8px 0 0;
		font-size: 17px;
		line-height: 1.2;
	}

	.units {
		display: flex;
		justify-content: center;
		gap: clamp(8px, 1.1vw, 14px);
	}

	.unit {
		display: flex;
		flex-direction: column;
		align-items: center;
		/* wide enough for two digits, so the boxes don't jitter as they tick */
		min-width: 2.2em;
		padding: 0.28em 0.3em 0.22em;
		border: clamp(4px, 0.55vw, 7px) solid var(--mode-edge);
		border-radius: 2px;
		background: var(--mode);
		font-size: clamp(30px, 3.6vw, 46px);
		line-height: 1;
		color: var(--mode-on);
	}

	.num {
		font-variant-numeric: tabular-nums;
	}

	.unit-name {
		margin-top: 0.15em;
		font-size: 0.4em;
	}

	/* Clear of the window's x, which stays put while this scrolls under it (on
	   a phone the countdown is further down, on its own row). A narrower
	   window has less padding there already (Window.svelte), so it needs more. */
	@media (min-width: 761px) {
		.countdown {
			margin-right: calc(112px - clamp(16px, 4vw, 56px));
		}
	}

	/* small phones: four boxes in the width there is */
	@media (max-width: 400px) {
		.unit {
			min-width: 2.1em;
			font-size: 7.4vw;
		}
	}
</style>
