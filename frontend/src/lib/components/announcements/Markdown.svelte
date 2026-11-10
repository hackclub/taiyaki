<script lang="ts" module>
	// Devlogs reuse this component and are written by students, then shown to
	// other users — so no inline styles or form controls (fake-login overlays).
	const PURIFY_CONFIG = {
		FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea'],
		FORBID_ATTR: ['style'],
	};

	// marked and DOMPurify are about 24KB gzipped, so they load the first time
	// something is rendered instead of with every page of the app. Shared by
	// every instance, so they're only fetched once.
	let renderer: Promise<(source: string) => string> | undefined;

	function loadRenderer() {
		renderer ??= Promise.all([import('marked'), import('dompurify')]).then(
			([{ marked }, { default: DOMPurify }]) =>
				(source: string) =>
					DOMPurify.sanitize(marked.parse(source, { breaks: true, gfm: true }) as string, PURIFY_CONFIG),
		);
		return renderer;
	}
</script>

<script lang="ts">
	let { source = '' }: { source?: string } = $props();

	let render = $state<((source: string) => string) | undefined>();

	// Effects only run in the browser, which DOMPurify needs (it sanitizes
	// against a real DOM). Announcement bodies and devlogs are fetched
	// client-side anyway, so nothing renders during SSR.
	$effect(() => {
		if (source && !render) loadRenderer().then((fn) => (render = fn));
	});

	const html = $derived(render && source ? render(source) : '');
</script>

<div>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized above -->
	{@html html}
</div>
