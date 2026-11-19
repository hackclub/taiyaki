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
	<!-- one dropdown per question: tap the question to show its answer -->
	<div class="faq">
		{#each items as item (item.faqItemId)}
			<details>
				<summary>
					<span class="question">{item.question}</span>
					<span class="sign" aria-hidden="true"></span>
				</summary>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped by parseInlineMarkdown -->
				<div class="answer">{@html parseInlineMarkdown(item.answer)}</div>
			</details>
		{/each}
	</div>
{/if}

<style>
	/* A plain list of questions split by thin lines. The theme draws every
	   <details> as a hand-drawn box; that's turned off here so the list
	   stays clean. */
	.faq {
		/* the window lays its contents out as a column that shrinks to fit */
		width: 100%;
		border-top: 2px solid rgb(134 98 50 / 0.2);
	}

	.faq details {
		margin: 0;
		padding: 0;
		border-bottom: 2px solid rgb(134 98 50 / 0.2);
		--box-fill: none;
		--box-shadow: none;
	}

	.faq details::before {
		display: none;
	}

	/* The question row: the whole row opens it, with a + on the right that
	   turns into a × when open. Questions are the darker brown (about 4:1
	   on the window's beige). */
	.faq summary {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 14px 4px;
		list-style: none;
		color: #866232;
	}

	.faq summary::-webkit-details-marker {
		display: none;
	}

	.faq summary:hover .question,
	.faq summary:focus-visible .question {
		color: var(--ink);
	}

	.faq summary:focus-visible {
		outline: 3px dashed var(--ink-soft);
		outline-offset: 2px;
	}

	.question {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		transition: color 120ms ease;
	}

	/* the + / ×, drawn with two bars so it needs no font or icon */
	.sign {
		position: relative;
		flex: none;
		width: 16px;
		height: 16px;
		transition: transform 180ms ease;
	}

	.sign::before,
	.sign::after {
		content: '';
		position: absolute;
		left: 0;
		top: 7px;
		width: 16px;
		height: 3px;
		border-radius: 2px;
		background: currentColor;
	}

	.sign::after {
		transform: rotate(90deg);
	}

	details[open] .sign {
		transform: rotate(45deg);
	}

	/* a step lighter than the questions so each question leads; still
	   readable (about 3.6:1 on the window's beige, 4.8:1 on white) */
	.answer {
		padding: 0 36px 16px 4px;
		overflow-wrap: anywhere;
		color: #8f6c3e;
	}

	@media (max-width: 520px) {
		.faq summary {
			padding: 12px 2px;
			gap: 12px;
		}

		.answer {
			padding: 0 2px 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sign,
		.question {
			transition: none;
		}
	}
</style>
