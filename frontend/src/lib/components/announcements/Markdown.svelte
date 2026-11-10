<script lang="ts">
	import { browser } from '$app/env';
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';

	let { source = '' }: { source?: string } = $props();

	// Devlogs reuse this component and are written by students, then shown to
	// other users — so no inline styles or form controls (fake-login overlays).
	const PURIFY_CONFIG = {
		FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea'],
		FORBID_ATTR: ['style'],
	};

	// Sanitize only in the browser (DOMPurify needs a DOM). Announcement bodies
	// are fetched client-side anyway, so nothing renders during SSR.
	const html = $derived(
		browser && source
			? DOMPurify.sanitize(
					marked.parse(source, { breaks: true, gfm: true }) as string,
					PURIFY_CONFIG,
				)
			: '',
	);
</script>

<div>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized above -->
	{@html html}
</div>
