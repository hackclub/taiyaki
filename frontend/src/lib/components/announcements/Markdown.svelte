<script lang="ts">
	import { browser } from '$app/environment';
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';

	let { source = '' }: { source?: string } = $props();

	// Sanitize only in the browser (DOMPurify needs a DOM). Announcement bodies
	// are fetched client-side anyway, so nothing renders during SSR.
	const html = $derived(
		browser && source
			? DOMPurify.sanitize(marked.parse(source, { breaks: true, gfm: true }) as string)
			: '',
	);
</script>

<div>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized above -->
	{@html html}
</div>
