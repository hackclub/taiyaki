<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';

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

	function handleNext(e: SubmitEvent) {
		e.preventDefault();
		if (!allChecked) return;
		goto(`/app?window=ship&project=${projectId}&step=project`);
	}
</script>

<div>
	<h1>Ready to submit?</h1>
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

		<a href={`/app?window=project&project=${projectId}`}>Back</a>
		<button type="submit" disabled={!allChecked}>Next</button>
	</form>
</div>
