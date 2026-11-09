<script lang="ts">
	import yaml from 'js-yaml';
	import faqRaw from '#lib/data/faq.yaml?raw';
	import { parseInlineMarkdown } from '#lib/markdown.ts';

	const items = (yaml.load(faqRaw) ?? []) as { question: string; answer: string }[];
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
