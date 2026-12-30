<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { page } from '$app/state';

	let guides = $state<components['schemas']['GuideSummaryResponse'][] | null>(null);
	let failed = $state(false);

	const backPath = $derived(page.url.searchParams.get('from') === 'app' ? '/app' : '/');

	onMount(() => {
		api
			.GET('/api/help/guides')
			.then(({ data }) => {
				if (data) guides = data;
				else failed = true;
			})
			.catch(() => (failed = true));
	});
</script>

<svelte:head>
	<title>Guides</title>
</svelte:head>

<div class="tk-paper">
	<a href={backPath} class="tk-back">← back</a>
	<h1>Guides</h1>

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
					<a href="/guides/{guide.guideId}{page.url.searchParams.get('from') === 'app' ? '?from=app' : ''}">{guide.title}</a>
					{#if guide.summary}
						<p class="summary">{guide.summary}</p>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.summary {
		margin: 4px 0 0;
		opacity: 0.75;
	}
</style>
