<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { backOut, cubicIn } from 'svelte/easing';
	import { fade } from 'svelte/transition';

	// narrow: half the usual width, for short content like the profile.
	// width: any other width, for content that needs a bit more room.
	// Without onclose the window can't be closed (onboarding): no x, Escape
	// and outside clicks do nothing, and the scene behind isn't dimmed.
	// noX: still closable with Escape or an outside click, but without the x,
	// for windows that have their own way back (the shop item).
	// noScrollbar: still scrolls, but with no scrollbar drawn (the explore
	// feed, where the fade at the edges already shows there's more).
	let {
		label,
		onclose,
		noX = false,
		narrow = false,
		noScrollbar = false,
		width,
		children,
	}: {
		label: string;
		onclose?: () => void;
		noX?: boolean;
		narrow?: boolean;
		noScrollbar?: boolean;
		width?: string;
		children: Snippet;
	} = $props();

	const showX = $derived(!!onclose && !noX);

	let dialog: HTMLDialogElement;

	// showModal gives us focus trapping and keeps the rest of the page inert.
	// Focus starts on the window itself rather than its first link or button,
	// so nothing opens with a focus ring drawn around it.
	onMount(() => {
		dialog.showModal();
		dialog.focus();
	});

	const reducedMotion =
		typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	// Pops up from slightly small with a little overshoot, and shrinks away
	// faster when closing. The browser's own close is instant, so every close
	// goes through onclose instead: the parent removes this component and the
	// window animates out while still open.
	function pop(_node: Element, { closing }: { closing: boolean }) {
		return {
			duration: reducedMotion ? 0 : closing ? 140 : 220,
			easing: closing ? cubicIn : backOut,
			css: (t: number) =>
				`opacity: ${t}; transform: translateY(${(1 - t) * 12}px) scale(${0.92 + 0.08 * t});`,
		};
	}

	// Clicks on the frame land on the dialog element too, so only count clicks
	// outside its box as clicks on the backdrop.
	function onBackdropClick(e: MouseEvent) {
		if (e.target !== dialog) return;
		const r = dialog.getBoundingClientRect();
		const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
		if (!inside) onclose?.();
	}
</script>

{#if onclose}
	<div class="backdrop" transition:fade|global={{ duration: reducedMotion ? 0 : 160 }}></div>
{/if}

<dialog
	bind:this={dialog}
	class="tk-window"
	class:narrow
	style:width
	tabindex="-1"
	aria-label={label}
	in:pop|global={{ closing: false }}
	out:pop|global={{ closing: true }}
	oncancel={(e) => {
		// Escape: keep the dialog open so it can animate out (or at all, when
		// it can't be closed)
		e.preventDefault();
		onclose?.();
	}}
	onclick={onBackdropClick}
>
	<!-- the x sits in the frame's corner, outside the scrolling part, so it
	     stays put and the scrollbar can start below it -->
	{#if showX}
		<button type="button" class="close" onclick={onclose} aria-label="Close">x</button>
	{/if}
	<div class="body" class:closable={showX} class:no-scrollbar={noScrollbar}>
		{@render children()}
	</div>
</dialog>

<style>
	/* scrolls with the wheel, touch and keys, but draws no scrollbar */
	.body.no-scrollbar {
		scrollbar-width: none;
	}

	.body.no-scrollbar::-webkit-scrollbar {
		display: none;
	}

	/* The dialog's own ::backdrop can't be animated out, so a plain fixed
	   layer under it does the dimming instead. */
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 10;
		background: rgb(0 40 70 / 0.35);
	}

	/* window.webp is the frame art: a 1536×864 canvas with the box at roughly
	   x 83–1469, y 62–802 and transparent margins around it. The slices take
	   in the margin plus the border, and the outset pushes the margin back out
	   so the drawn border sits on the dialog's edge. Everything is scaled 0.75. */
	.tk-window {
		width: min(1280px, 92vw);
		max-width: none;
		max-height: 90svh;
		padding: 0;
		border: solid transparent;
		border-width: 18px 18px 18px 18px;
		border-image-source: url(../assets/hero/window.webp);
		border-image-slice: 92 96 91 113 fill;
		border-image-width: 69px 72px 68px 85px;
		border-image-outset: 46px 50px 46px 62px;
		border-image-repeat: stretch;
		/* While the pop animation scales the window, the browser draws the nine
		   frame slices at fractional pixels and faint seams open between them,
		   showing the page through as lines around the inner box. A solid fill
		   the same cream as the frame's middle sits under them and hides them.
		   Clipped to the padding box, it starts just inside the drawn border. */
		background: #fbd9a5 padding-box;
		color: var(--ink);
		overflow: visible;
		/* Where the x sits, and the scrolling part's height and padding. Set
		   here so content can line things up with them (explore pins its
		   comments pane just under the x). */
		--window-x-top: clamp(14px, 2.2vw, 24px);
		--window-x-size: 72px;
		--window-body-max: calc(90svh - 36px);
		--window-pad-top: clamp(8px, 1.5vw, 20px);
		--window-pad-bottom: clamp(24px, 4vw, 48px);
		/* Colours tuned for the cream frame (about #e8dbb0). Tan on cream was
		   1.4:1 and unreadable, so: a darker body brown (7.4:1), deep sky blue
		   for headings, accents and buttons (3.8:1 as large text, and about 5:1
		   for the cream button text on it). Edges, shadows and finished steps
		   stay tan. */
		--ink: #5a3a14;
		--ink-soft: #7a5a30;
		--text-accent: #0a6fb8;
		--sky-deep: #0a6fb8;
		--sky: #c4a06a;
		--sky-pale: #fff8ec;
		--sky-link: #8a7656;
	}

	/* The outlined title keeps the frame's tan: its white outline carries it. */
	.tk-window :global(h1) {
		color: #e1b779;
	}

	/* Labels (field group titles and plain tags) stay brown like the text, not
	   the window's blue accent. Coloured tags keep their own colour. */
	.tk-window :global(legend),
	.tk-window :global(.tk-tag:not(.tk-tag--grass, .tk-tag--warn, .tk-tag--danger, .tk-tag--blue)) {
		color: var(--ink);
	}

	/* The theme greys disabled buttons by fading them, which left pale text on
	   a pale box. Here they're a flat blue-grey with dark text: clearly not
	   ready, still readable (4.9:1). */
	.tk-window :global(button:disabled:not(.spot, .close, .tk-plain)) {
		--box-fill: #c9d8e3;
		--box-shadow: -6px 5px 0 #a9bccb;
		color: #3f5b72;
		opacity: 1;
		filter: drop-shadow(var(--box-shadow));
		cursor: not-allowed;
	}

	/* fields are white with a tan edge, so they stand out from the cream */
	.tk-window :global(input:not([type='checkbox']):not([type='radio']):not([type='file'])),
	.tk-window :global(textarea),
	.tk-window :global(select) {
		background: #fff;
		box-shadow: inset 0 0 0 2px #d9c08c;
	}

	.tk-window :global(input:not([type='checkbox']):not([type='radio']):not([type='file']):focus),
	.tk-window :global(textarea:focus),
	.tk-window :global(select:focus) {
		box-shadow: inset 0 0 0 3px #c4a06a;
	}

	/* With no close button the dialog focuses itself, and Chrome rings it */
	.tk-window:focus,
	.tk-window:focus-visible {
		outline: none;
	}

	.tk-window::backdrop {
		background: none;
	}

	.tk-window.narrow {
		width: min(640px, 92vw);
	}

	/* The scrolling part. Its corners are rounded and its top and bottom 28px
	   fade out, so content scrolling past the edge softens away instead of
	   being sliced off flat (half-cut headings, square-cut tiles). It's kept
	   8px off the frame's right edge with a thin scrollbar, so the scrollbar
	   has its own lane beside the x instead of sitting on the drawn border. */
	.body {
		position: relative;
		max-height: var(--window-body-max);
		overflow-y: auto;
		scrollbar-width: thin;
		margin-right: 8px;
		border-radius: 14px;
		--fade: 28px;
		mask-image: linear-gradient(
			to bottom,
			transparent 0,
			#000 var(--fade),
			#000 calc(100% - var(--fade)),
			transparent 100%
		);
		/* the left side is a little tighter than the right */
		padding: var(--window-pad-top) clamp(16px, 4vw, 56px) var(--window-pad-bottom) clamp(16px, 3vw, 40px);
	}

	/* The heading sits a little way down, with a tighter gap to the text
	   under it. In a window with an x it stops short of the x. */
	.body :global(h1) {
		margin-top: clamp(16px, 2.5vw, 28px);
		margin-bottom: 0.45em;
	}

	.body.closable :global(h1:first-child) {
		margin-right: 76px;
	}

	/* close.webp is a drawn square with a little transparent margin, at 2x the
	   button's 72px. The x is a plain letter because Taiyaki has no × symbol.
	   It's pinned to the frame's top right, level with the heading, above the
	   scrolling part (whose fade would otherwise wash it out), and just left
	   of the scrollbar's lane (8px margin + a thin scrollbar + a gap). */
	.tk-window .close {
		position: absolute;
		top: var(--window-x-top);
		right: 30px;
		z-index: 2;
		margin: 0;
		width: var(--window-x-size);
		height: var(--window-x-size);
		padding: 0 0 6px;
		border: 0;
		background: url(../assets/hero/close.webp) center / contain no-repeat;
		box-shadow: none;
		color: #fff;
		font: 48px/1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		transition: transform 120ms ease;
	}

	.tk-window .close:hover {
		transform: scale(1.08) rotate(-4deg);
	}

	.tk-window .close:active {
		transform: scale(0.94);
	}

	/* Plain links and list rows on the cream frame use the body brown. */
	.tk-window :global(a:not(.tk-button)),
	.tk-window :global(.tk-list li) {
		color: var(--ink);
	}

	/* pages written for the sky use white text, which vanishes on the frame */
	.tk-window :global(.tk-onSky),
	.tk-window :global(.tk-tile--new) {
		color: var(--ink);
		text-shadow: none;
	}

	.tk-window :global(.tk-tile--new) {
		outline-color: var(--ink-soft);
	}

	/* boxes keep the frame's tan edge, not the accent blue */
	.tk-window :global(.tk-tile),
	.tk-window :global(.tk-card),
	.tk-window :global(.tk-paper) {
		--box-shadow: -9px 6px 0 #e1b779;
	}

	.tk-window :global(.tk-stat),
	.tk-window :global(.tk-button--ghost) {
		--box-shadow: -6px 5px 0 #e1b779;
	}

	.tk-window :global(.tk-steps li.current) {
		background: #e1b779;
	}

	/* keyboard focus ring: brown, so it still shows on the cream */
	.tk-window :global(button:focus-visible),
	.tk-window :global(a:focus-visible) {
		outline-color: var(--ink-soft);
	}
</style>
