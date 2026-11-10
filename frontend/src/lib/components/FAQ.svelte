<script lang="ts">
	// parsed at build time (yamlData in vite.config.ts), so no YAML parser ships
	import faq from '#lib/data/faq.yaml';
	import { parseInlineMarkdown } from '#lib/markdown.ts';

	const items = (faq ?? []) as { question: string; answer: string }[];
</script>

{#if items.length === 0}
	<!-- the site draws everything lowercase; these keep their capitals -->
	<p>we'll have this soon <span style:text-transform="none">TM :D</span></p>
{:else}
	<dl>
		{#each items as item, i (i)}
			<dt>{item.question}</dt>
			<dd>{@html parseInlineMarkdown(item.answer)}</dd>
		{/each}
	</dl>
{/if}
