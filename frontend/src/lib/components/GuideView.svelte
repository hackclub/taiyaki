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
		<Markdown source={guide.body} embeds />
	</div>
{/if}

<style>
	.guide-body :global(:is(h2, h3, h4, h5, h6)) {
		color: #6b4a22;
		text-shadow: none;
		-webkit-text-stroke: 0.02em currentColor;
	}

	.guide-body :global(img) {
		max-width: 100%;
		height: auto;
		border-radius: 12px;
	}

	/* Google Slides, Figma and Canva links on their own line (see #lib/embeds.ts) */
	.guide-body :global(.embed) {
		margin: 0 0 1em;
	}

	.guide-body :global(.embed iframe) {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		border: 3px solid #ecd2a6;
		border-radius: 12px;
		background: #fff8ec;
	}

	/* designs are usually taller than a slide */
	.guide-body :global(.embed-figma iframe) {
		aspect-ratio: 4 / 3;
	}

	.guide-body :global(.embed-open) {
		display: inline-block;
		margin-top: 4px;
		font-size: 0.8em;
		color: #b06f2a;
	}
</style>
