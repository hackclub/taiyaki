<script lang="ts">
	import { browser } from '$app/env';
	import { TextField, Checkbox } from '#lib/components/index.ts';
	import { marked } from 'marked';
	import DOMPurify from 'dompurify';
	import { embedLinks } from '#lib/embeds.ts';

	export type GuideFormState = {
		title: string;
		summary: string;
		body: string;
		isActive: boolean;
	};

	let { form = $bindable() }: { form: GuideFormState } = $props();

	const previewHtml = $derived(
		browser && form.body
			? embedLinks(DOMPurify.sanitize(marked.parse(form.body, { breaks: true }) as string))
			: '',
	);
</script>

<div class="space-y-4">
	<div class="space-y-2">
		<label class="text-sm font-medium text-ds-text-secondary" for="g-title">Title *</label>
		<TextField id="g-title" placeholder="Setting up Hackatime" bind:value={form.title} />
	</div>

	<div class="space-y-2">
		<label class="text-sm font-medium text-ds-text-secondary" for="g-summary">Summary</label>
		<TextField id="g-summary" placeholder="Track your hours in a few minutes." bind:value={form.summary} />
		<p class="text-[11px] text-ds-text-secondary">Optional. One line under the title in the guides list.</p>
	</div>

	<div class="space-y-2">
		<label class="text-sm font-medium text-ds-text-secondary" for="g-body">Guide (Markdown) *</label>
		<div class="grid gap-3 md:grid-cols-2">
			<textarea
				id="g-body"
				rows="18"
				placeholder="## Step 1&#10;&#10;Go to [hackatime](https://hackatime.hackclub.com) and…&#10;&#10;![screenshot](https://…)"
				bind:value={form.body}
				class="w-full rounded-lg border border-ds-border bg-ds-surface2 px-3 py-2 font-mono text-sm text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none"
			></textarea>
			<div class="overflow-y-auto rounded-lg border border-ds-border bg-ds-surface2 px-3 py-2" style="max-height: 28rem;">
				{#if previewHtml}
					<div class="guide-preview text-sm text-ds-text">{@html previewHtml}</div>
				{:else}
					<p class="text-sm text-ds-text-placeholder">Markdown preview…</p>
				{/if}
			</div>
		</div>
		<p class="text-[11px] text-ds-text-secondary">
			To embed Google Slides, a Figma file or a Canva design, paste its link on a line of its own. The slides
			need to be shared as "anyone with the link" (or published to the web), and the Figma file shared
			publicly. For Canva, use the public view link (canva.com/design/…/view); short canva.link links stay
			plain links.
		</p>
	</div>

	<label class="flex items-center gap-2 border-t border-ds-border pt-3 text-sm text-ds-text-secondary">
		<Checkbox bind:checked={form.isActive} />
		Shown to players <span class="text-ds-text-placeholder">— uncheck to hide it without deleting</span>
	</label>
</div>

<style>
	.guide-preview :global(h1),
	.guide-preview :global(h2),
	.guide-preview :global(h3) {
		font-weight: 700;
		margin: 0.6em 0 0.3em;
	}
	.guide-preview :global(h1) {
		font-size: 1.3em;
	}
	.guide-preview :global(h2) {
		font-size: 1.15em;
	}
	.guide-preview :global(p) {
		margin: 0 0 0.6em;
	}
	.guide-preview :global(ul),
	.guide-preview :global(ol) {
		margin: 0 0 0.6em;
		padding-left: 1.25em;
	}
	.guide-preview :global(ul) {
		list-style: disc;
	}
	.guide-preview :global(ol) {
		list-style: decimal;
	}
	.guide-preview :global(a) {
		text-decoration: underline;
	}
	.guide-preview :global(img) {
		max-width: 100%;
		border-radius: 6px;
	}
	.guide-preview :global(code) {
		font-family: ui-monospace, monospace;
		background: rgba(127, 127, 127, 0.15);
		padding: 0.1em 0.3em;
		border-radius: 4px;
	}
	.guide-preview :global(strong) {
		font-weight: 700;
	}
	.guide-preview :global(.embed) {
		margin: 0 0 0.6em;
	}
	.guide-preview :global(.embed iframe) {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		border: 1px solid rgba(127, 127, 127, 0.3);
		border-radius: 6px;
	}
	.guide-preview :global(.embed-figma iframe) {
		aspect-ratio: 4 / 3;
	}
	.guide-preview :global(.embed-open) {
		font-size: 0.85em;
		text-decoration: underline;
	}
</style>
