<script lang="ts">
	// One guide, in its own window (opened from the guides list).
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';
	import Markdown from './announcements/Markdown.svelte';

	let { guideId }: { guideId: number } = $props();

	let guide = $state<components['schemas']['GuideResponse'] | null>(null);
	let failed = $state(false);

	onMount(() => {
		api
			.GET('/api/help/guides/{id}', { params: { path: { id: guideId } } })
			.then(({ data }) => {
				if (data) guide = data;
				else failed = true;
			})
			.catch(() => (failed = true));
	});
</script>

{#if failed}
	<p>couldn't find that guide, it may have been taken down.</p>
	<p><a href="/app?window=guides">see all guides</a></p>
{:else if !guide}
	<p>loading...</p>
{:else}
	<h1 data-text={guide.title}>{guide.title}</h1>
	<div class="guide-body">
		<Markdown source={guide.body} />
	</div>
{/if}

<style>
	.guide-body :global(img) {
		max-width: 100%;
		height: auto;
		border-radius: 12px;
	}
</style>
