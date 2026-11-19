<script lang="ts">
	// The FAQ is written in the admin dashboard (FAQ page) and is public, so the
	// landing page can show it before sign-in.
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { parseInlineMarkdown } from '#lib/markdown.ts';
	import type { components } from '#lib/api/index.ts';

	let items = $state<components['schemas']['FaqItemResponse'][] | null>(null);
	let failed = $state(false);

	onMount(() => {
		api
			.GET('/api/help/faq')
			.then(({ data }) => {
				if (data) items = data;
				else failed = true;
			})
			.catch(() => (failed = true));
	});
</script>

{#if failed}
	<p>couldn't load the faq, try again in a bit?</p>
{:else if items === null}
	<p>loading...</p>
{:else if items.length === 0}
	<!-- the site draws everything lowercase; these keep their capitals -->
	<p>we'll have this soon <span style:text-transform="none">TM :D</span></p>
{:else}
	<dl>
		{#each items as item (item.faqItemId)}
			<dt>{item.question}</dt>
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by parseInlineMarkdown -->
			<dd>{@html parseInlineMarkdown(item.answer)}</dd>
		{/each}
	</dl>
{/if}
