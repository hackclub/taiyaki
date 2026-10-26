<script lang="ts">
	import yaml from 'js-yaml';
	import faqRaw from '$lib/data/faq.yaml?raw';
	import { parseInlineMarkdown } from '$lib/markdown';

	const items = (yaml.load(faqRaw) ?? []) as { question: string; answer: string }[];
</script>

{#if items.length === 0}
	<p>No questions yet.</p>
{:else}
	<dl>
		{#each items as item, i (i)}
			<dt>{item.question}</dt>
			<dd>{@html parseInlineMarkdown(item.answer)}</dd>
		{/each}
	</dl>
{/if}
