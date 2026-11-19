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
	<!-- each question and its answer get their own card (a <div> grouping a
	     <dt> and <dd> is allowed inside a <dl>) -->
	<dl class="faq">
		{#each items as item (item.faqItemId)}
			<div class="item">
				<dt>{item.question}</dt>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by parseInlineMarkdown -->
				<dd>{@html parseInlineMarkdown(item.answer)}</dd>
			</div>
		{/each}
	</dl>
{/if}

<style>
	/* One card per question, stacked with room between them, so the FAQ reads
	   one question at a time instead of as a wall of text. The cards are a
	   faint brown wash with a soft brown edge, which shows on both the
	   window's beige and the white /faq page. */
	.faq {
		display: flex;
		flex-direction: column;
		gap: 14px;
		/* the window lays its contents out as a column that shrinks to fit,
		   which would leave the cards narrow */
		width: 100%;
		box-sizing: border-box;
	}

	.item {
		padding: 14px 18px 12px;
		border: 2px solid rgb(134 98 50 / 0.22);
		border-radius: 16px;
		background: rgb(134 98 50 / 0.07);
	}

	/* Questions are a brown just lighter than the answers (--ink), so they
	   stand apart but stay readable on the beige (about 4:1). A dashed rule
	   under each one splits it from its answer. */
	.faq dt {
		color: #866232;
		padding-bottom: 8px;
		margin-bottom: 8px;
		border-bottom: 2px dashed rgb(134 98 50 / 0.25);
	}

	.faq dd {
		margin: 0;
	}

	@media (max-width: 520px) {
		.faq {
			gap: 10px;
		}

		.item {
			padding: 12px 14px 10px;
		}
	}
</style>
