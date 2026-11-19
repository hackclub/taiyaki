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
	<dl class="faq">
		{#each items as item (item.faqItemId)}
			<dt>{item.question}</dt>
			<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by parseInlineMarkdown -->
			<dd>{@html parseInlineMarkdown(item.answer)}</dd>
		{/each}
	</dl>
{/if}

<style>
	/* Questions are whole sentences, so each one sits above its answer at any
	   width instead of in a column beside it. They're a brown just lighter
	   than the answers (--ink), so they stand apart but stay readable on the
	   window's beige (about 4:1, where the usual label colour is under 2:1). */
	.faq {
		display: block;
	}

	.faq dt {
		color: #866232;
	}

	.faq dd {
		margin: 4px 0 18px;
	}

	.faq dd:last-child {
		margin-bottom: 0;
	}
</style>
