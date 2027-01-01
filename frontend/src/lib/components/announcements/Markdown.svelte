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
	// For text inside a card that is itself a link: links can't nest, so keep
	// their words and drop the tags, and leave images out.
	const CARD_PURIFY_CONFIG = {
		...PURIFY_CONFIG,
		FORBID_TAGS: [...PURIFY_CONFIG.FORBID_TAGS, 'a', 'area', 'img', 'video', 'audio'],
	};

	type Render = (source: string, opts: { demoteHeadings: boolean; card: boolean }) => string;
	let renderer: Promise<Render> | undefined;

	// marked only ever writes plain <h1>…<h6> tags, and any < in the text is
	// escaped, so renaming the tags is safe; DOMPurify still runs after.
	const demote = (html: string) =>
		html.replace(/<(\/?)h([1-6])\b/g, (_m, slash: string, n: string) => `<${slash}h${Math.min(6, Number(n) + 1)}`);

	function loadRenderer() {
		renderer ??= Promise.all([import('marked'), import('dompurify')]).then(
			([{ marked }, { default: DOMPurify }]): Render =>
				(source, { demoteHeadings, card }) => {
					const html = marked.parse(source, { breaks: true, gfm: true }) as string;
					return DOMPurify.sanitize(
						demoteHeadings ? demote(html) : html,
						card ? CARD_PURIFY_CONFIG : PURIFY_CONFIG,
					);
				},
		);
		return renderer;
	}
</script>

<script lang="ts">
	import { embedLinks } from '#lib/embeds.ts';

	// devlog: styles the markdown for a devlog body, sized for a card instead
	// of the page (see the styles below). Its headings also come out a level
	// down (# is an h2), since they sit under the window's own h1 title and
	// the window and theme style every h1 as a page title.
	// embeds: a Google Slides, Figma or Canva link on its own line shows as the
	// slides or design itself (see #lib/embeds.ts). Only for guides, which
	// admins write; devlogs and announcements leave it off.
	// card: for previews inside a link (no links or media).
	let {
		source = '',
		devlog = false,
		embeds = false,
		card = false,
	}: { source?: string; devlog?: boolean; embeds?: boolean; card?: boolean } = $props();

	let render = $state<Render | undefined>();

	// Effects only run in the browser, which DOMPurify needs (it sanitizes
	// against a real DOM). Announcement bodies and devlogs are fetched
	// client-side anyway, so nothing renders during SSR.
	$effect(() => {
		if (source && !render) loadRenderer().then((fn) => (render = fn));
	});

	const html = $derived.by(() => {
		if (!render || !source) return '';
		const clean = render(source, { demoteHeadings: devlog, card });
		return embeds ? embedLinks(clean) : clean;
	});
</script>

<div class:devlog>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized above -->
	{@html html}
</div>

<style>
	/*
	  Devlog markdown. The site's Taiyaki font has one weight and no italic, so
	  the browser's faked bold and italic look almost like plain text, and the
	  theme's headings are page sized (a # heading came out as big as the
	  window title). So everything here gets its own look, sized for a card:
	  headings a step or two up from the text in the dark ink with a dashed
	  rule, bold drawn thicker, italic in the softer brown, and quotes, code
	  and rules in the window's tans.
	*/
	.devlog {
		overflow-wrap: anywhere;
	}

	.devlog > :global(:first-child) {
		margin-top: 0;
	}

	.devlog > :global(:last-child) {
		margin-bottom: 0;
	}

	/* headings, one level down from what was written: # is h2, ## is h3… */
	.devlog :global(:is(h2, h3, h4, h5, h6)) {
		margin: 0.9em 0 0.35em;
		padding: 0;
		font-weight: 700;
		line-height: 1.15;
		color: #6b4a22;
		text-shadow: none;
		-webkit-text-stroke: 0.03em currentColor;
	}

	/* a little under the explore card's project title (32px), over the
	   20px text */
	.devlog :global(h2) {
		font-size: 26px;
	}

	.devlog :global(h3) {
		font-size: 23px;
	}

	.devlog :global(:is(h4, h5, h6)) {
		font-size: 21px;
	}

	.devlog :global(:is(h2, h3)) {
		padding-bottom: 0.15em;
		border-bottom: 3px dashed #ecd2a6;
	}

	.devlog :global(p) {
		margin: 0 0 0.7em;
	}

	/* a heavier stroke reads as bold where the font has no bold */
	.devlog :global(:is(strong, b)) {
		color: #5e3f18;
		-webkit-text-stroke: 0.035em currentColor;
	}

	.devlog :global(:is(em, i)) {
		color: #a0703a;
	}

	.devlog :global(del) {
		color: var(--ink-soft);
	}

	.devlog :global(a) {
		color: #b06f2a;
		text-decoration-thickness: 2px;
		text-underline-offset: 3px;
	}

	.devlog :global(:is(ul, ol)) {
		margin: 0 0 0.7em;
		padding-left: 1.4em;
	}

	.devlog :global(ul) {
		list-style: disc;
	}

	.devlog :global(ol) {
		list-style: decimal;
	}

	.devlog :global(li) {
		margin: 0.15em 0;
		padding: 0;
		border: 0;
	}

	.devlog :global(li::marker) {
		color: #c4a06a;
	}

	.devlog :global(blockquote) {
		margin: 0 0 0.7em;
		padding: 4px 0 4px 16px;
		border-left: 5px solid #e1b779;
		color: var(--ink-soft);
		font-style: italic;
	}

	.devlog :global(blockquote > :last-child) {
		margin-bottom: 0;
	}

	.devlog :global(code) {
		padding: 1px 6px;
		border-radius: 6px;
		background: #fff3df;
		color: #6b4a22;
		font: 0.85em/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
	}

	.devlog :global(pre) {
		margin: 0 0 0.7em;
		padding: 12px 16px;
		overflow-x: auto;
		border-radius: 10px;
		background: #fff3df;
	}

	.devlog :global(pre code) {
		padding: 0;
		background: none;
	}

	.devlog :global(hr) {
		margin: 1em 0;
		border: 0;
		border-top: 3px dashed #ecd2a6;
	}

	.devlog :global(img) {
		max-width: 100%;
		border-radius: 8px;
	}

	.devlog :global(table) {
		margin: 0 0 0.7em;
		border-collapse: collapse;
	}

	.devlog :global(:is(th, td)) {
		padding: 4px 10px;
		border: 2px solid #ecd2a6;
	}
</style>
