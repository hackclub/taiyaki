<script lang="ts">
	import { goto } from '$app/navigation';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import { fetchShipCheck, type SortedShipCheck } from '#lib/shipCheck.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	const checklistItems = [
		'You have an experienceable link (a URL where anyone can try your project now).',
		"Your project has a screenshot uploaded (if it's difficult to experience, add a video to your README).",
		'Your README has a screenshot of your project.',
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
	function runCheck() {
		checking = true;
		fetchShipCheck(projectId).then((c) => {
			check = c;
			checking = false;
		});
	}
	$effect(() => {
		if (projectId) runCheck();
	});

	let blocked = $derived((check?.blockers.length ?? 0) > 0);
	let noHackatime = $derived(check?.blockers.some((i) => i.code === 'no_hackatime') ?? false);
	// Hackatime turned the token down or was unreachable. Not a verdict, but a
	// re-link usually fixes the first, so offer it.
	let hackatimeTrouble = $derived(check?.unavailable.find((i) => i.code === 'hackatime_unavailable') ?? null);

	// Re-run the check once a (re-)link goes through. Only on the change from
	// unlinked to linked: the button also reports "linked" on mount when the
	// account is fine, and Hackatime being down shouldn't turn that into a loop.
	let hackatimeLinked = $state(false);
	let wasLinked = false;
	$effect(() => {
		const now = hackatimeLinked;
		if (now && !wasLinked) runCheck();
		wasLinked = now;
	});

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
			{#if noHackatime}
				<HackatimeLinkButton label="connect Hackatime" bind:linked={hackatimeLinked} />
			{/if}
		</div>
		<div class="tk-actions">
			<a href={`/app?window=project&project=${projectId}`} class="tk-button tk-button--ghost">back to project</a>
		</div>
	{:else}
		{#if checking}
			<p class="tk-muted lead">Checking your project…</p>
		{:else if hackatimeTrouble}
			<div class="tk-card notice">
				<p>{hackatimeTrouble.message}</p>
				<HackatimeLinkButton label="re-link Hackatime" bind:linked={hackatimeLinked} />
			</div>
		{:else if check && check.account.length > 0}
			<p class="tk-card notice heads-up">
				Heads up: before you can submit, you'll need to sort out a couple of things on Hack Club Auth. We'll walk you
				through it after your project details.
			</p>
		{:else}
			<p class="lead">Every project must be fully shipped. Confirm each item below.</p>
		{/if}

		<form class="wide" onsubmit={handleNext}>
			<fieldset>
				<legend class="sr-only">Shipped project requirements</legend>
				<div class="checklist">
					{#each checklistItems as item, i (item)}
						<label>
							<input type="checkbox" bind:checked={checked[i]} />
							{item}
						</label>
					{/each}
				</div>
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
		margin: 0 0 0.6em;
		padding-left: 1.2em;
	}

	/* clear of the card's offset shadow */
	.notice {
		max-width: 760px;
		margin-bottom: 24px;
	}

	.notice p:last-of-type {
		margin-bottom: 0.4em;
	}

	.heads-up {
		font-style: italic;
	}

	form.wide {
		max-width: none;
	}

	/* two columns of boxes, so the list fits on one screen */
	.checklist {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
		gap: 14px 20px;
	}

	/* the drawn-box look the theme gives fieldset > label, for labels in the grid */
	.checklist label {
		position: relative;
		isolation: isolate;
		display: flex;
		gap: 14px;
		align-items: flex-start;
		font-weight: 400;
		padding: 13px 16px 8px;
		margin-left: 10px;
		background: var(--sky-pale);
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		cursor: var(--cursor-hand);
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
