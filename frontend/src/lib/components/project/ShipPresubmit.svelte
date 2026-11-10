<script lang="ts">
	import { goto } from '$app/navigation';
	import { fetchShipCheck, type SortedShipCheck } from '#lib/shipCheck.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	const checklistItems = [
		'You have an experienceable link (a URL where anyone can try your project now).',
		"Your project has a screenshot uploaded (if it's difficult to experience, add a video to your README).",
		'Your project description clearly explains what it does.',
		"AI use is declared in your project's README.",
		'My README is not AI generated. About 50% of projects are rejected for having an AI-generated README.',
	];

	let checked = $state<boolean[]>(checklistItems.map(() => false));
	let allChecked = $derived(checked.every(Boolean));

	// Ask the server up front what would stop this ship, so a freeze, a pending
	// submission or a missing address shows now instead of on the last click.
	// If the check itself fails, don't hold anyone up: submit checks again.
	let check = $state<SortedShipCheck | null>(null);
	let checking = $state(true);
	$effect(() => {
		checking = true;
		fetchShipCheck(projectId).then((c) => {
			check = c;
			checking = false;
		});
	});

	let blocked = $derived((check?.blockers.length ?? 0) > 0);

	function handleNext(e: SubmitEvent) {
		e.preventDefault();
		if (!allChecked || blocked) return;
		goto(`/app?window=ship&project=${projectId}&step=project`);
	}
</script>

<div>
	<h1>Ready to submit?</h1>

	{#if check && blocked}
		<div class="tk-card notice" role="alert">
			<h3>You can't ship this right now</h3>
			<ul>
				{#each check.blockers as issue (issue.code)}
					<li>{issue.message}</li>
				{/each}
			</ul>
		</div>
		<div class="tk-actions">
			<a href={`/app?window=project&project=${projectId}`} class="tk-button tk-button--ghost">back to project</a>
		</div>
	{:else}
		{#if checking}
			<p class="tk-muted">Checking your project…</p>
		{:else if check && check.account.length > 0}
			<p class="tk-card notice heads-up">
				Heads up: before you can submit, you'll need to sort out a couple of things on Hack Club Auth. We'll walk you
				through it after your project details.
			</p>
		{/if}

		<p>Every project must be fully shipped. Confirm each item below.</p>

		<form onsubmit={handleNext}>
			<fieldset>
				<legend>Shipped project requirements</legend>
				{#each checklistItems as item, i (item)}
					<label>
						<input type="checkbox" bind:checked={checked[i]} />
						{item}
					</label>
				{/each}
			</fieldset>

			<div class="tk-actions">
				<a href={`/app?window=project&project=${projectId}`} class="tk-button tk-button--ghost">back</a>
				<button type="submit" class="tk-button--grass" disabled={!allChecked}>next</button>
			</div>
		</form>
	{/if}
</div>

<style>
	ul {
		margin: 0;
		padding-left: 1.2em;
	}

	/* clear of the card's offset shadow */
	.notice {
		max-width: 640px;
		margin-bottom: 28px;
	}

	.heads-up {
		font-style: italic;
	}
</style>
