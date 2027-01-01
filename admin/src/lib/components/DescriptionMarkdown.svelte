<script lang="ts">
	import { renderMarkdown } from '#lib/markdown.ts';

	// A student-written project description. Text size and color come from the
	// wrapper's class.
	let { source, class: className = '' }: { source: string; class?: string } = $props();

	const html = $derived(renderMarkdown(source, { breaks: true }));
</script>

<div class="description {className}">
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized in renderMarkdown -->
	{@html html}
</div>

<style>
	.description {
		overflow-wrap: anywhere;
	}

	/* Tailwind's preflight strips these */
	.description :global(:is(p, ul, ol, pre, blockquote, table)) {
		margin: 0 0 0.6em;
	}

	.description > :global(:last-child) {
		margin-bottom: 0;
	}

	.description :global(:is(h1, h2, h3, h4, h5, h6)) {
		margin: 0.6em 0 0.3em;
		font-size: 1.1em;
		font-weight: 700;
	}

	.description :global(ul) {
		list-style: disc;
		padding-left: 1.4em;
	}

	.description :global(ol) {
		list-style: decimal;
		padding-left: 1.4em;
	}

	.description :global(a) {
		text-decoration: underline;
	}

	.description :global(blockquote) {
		padding-left: 0.8em;
		border-left: 3px solid currentColor;
	}

	.description :global(pre) {
		overflow-x: auto;
	}

	.description :global(img) {
		max-width: 100%;
	}
</style>
