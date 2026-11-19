<script lang="ts">
	// The guides list, written in the admin dashboard (Guides page). Each one
	// opens in its own window, so back returns here.
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';

	let guides = $state<components['schemas']['GuideSummaryResponse'][] | null>(null);
	let failed = $state(false);

	onMount(() => {
		api
			.GET('/api/help/guides')
			.then(({ data }) => {
				if (data) guides = data;
				else failed = true;
			})
			.catch(() => (failed = true));
	});

	function openGuide(e: MouseEvent, guideId: number) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', { window: 'guide', guideId });
	}
</script>

{#if failed}
	<p>couldn't load the guides, try again in a bit?</p>
{:else if guides === null}
	<p>loading...</p>
{:else if guides.length === 0}
	<p>no guides yet, check back soon!</p>
{:else}
	<ul class="tk-list">
		{#each guides as guide (guide.guideId)}
			<li style:display="block">
				<a href="/app?window=guide&guide={guide.guideId}" onclick={(e) => openGuide(e, guide.guideId)}>
					{guide.title}
				</a>
				{#if guide.summary}
					<p class="summary">{guide.summary}</p>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.summary {
		margin: 4px 0 0;
		opacity: 0.75;
	}
</style>
