<script lang="ts">
	type Step = NonNullable<App.PageState['step']>;

	let { step }: { step: Step | undefined } = $props();

	// "you" is skipped when nothing's missing on Hack Club Auth, but it still
	// counts, so the bar doesn't change length between students.
	const STEPS: { id: Step; label: string }[] = [
		{ id: 'presubmit', label: 'checklist' },
		{ id: 'project', label: 'details' },
		{ id: 'personal', label: 'you' },
		{ id: 'finish', label: 'submit' },
	];

	let current = $derived(Math.max(0, STEPS.findIndex((s) => s.id === (step ?? 'presubmit'))));
</script>

<div class="ship-steps">
	<ol class="tk-steps" aria-label="Ship progress">
		{#each STEPS as s, i (s.id)}
			<li class:done={i < current} class:current={i === current} aria-current={i === current ? 'step' : undefined}>
				<span class="sr-only">{s.label}</span>
			</li>
		{/each}
	</ol>
	<p class="tk-muted caption" aria-hidden="true">step {current + 1} of {STEPS.length} · {STEPS[current].label}</p>
</div>

<style>
	.ship-steps {
		margin-bottom: 4px;
	}

	.ship-steps :global(.tk-steps) {
		margin-bottom: 6px;
	}

	.caption {
		font-size: 18px;
		margin: 0;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
