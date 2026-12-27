<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { crewStore } from '#lib/store/crewCache.ts';
	import { pollWhileVisible } from '#lib/perf.ts';
	import { anyModeOpen, canBuy, isStuck } from './crew.ts';
	import { CREW_DEMO } from './crew-demo.ts';
	import CrewArt from './CrewArt.svelte';
	import Flame from './Flame.svelte';

	// The dashboard's crew tile: in the top-right corner under the song CD,
	// with a speech bubble beside it saying where your crew is at. The first
	// time someone sees it while they could start a crew, everything else dims
	// and the tile sits big in the middle of the screen with a callout under
	// it. Dismissing that slides it back to its corner.
	let { onopen, openWindow }: { onopen: (e: MouseEvent) => void; openWindow: string | null | undefined } = $props();

	const POLL_MS = 5 * 60_000;
	const SEEN_KEY = 'crew.spotlightSeen';

	// ?crewdemo (dev builds only) shows the spotlight on every load
	const DEMO = import.meta.env.DEV && CREW_DEMO;
	let seen = $state(!DEMO && readSeen());

	const me = $derived($crewStore);
	const crew = $derived(me?.crew ?? null);
	const anyOpen = $derived(!!me && anyModeOpen(me));
	// already has a ticket: there's nothing left for a crew to win, so no nudging
	const done = $derived(!!me?.you.hasTicket);

	const bubble = $derived.by((): { text: string; flame?: boolean } | null => {
		if (!me) return null;
		if (crew) {
			if (crew.status === 'forming') return { text: 'invite a crewmate!' };
			if (crew.status === 'made_it') return { text: 'you made it!' };
			// Alone once signup has closed: no flame to keep, and a ticket bought
			// now would keep them out of any crew they could still win with.
			if (isStuck(me, crew)) return null;
			if (canBuy(me, crew)) return { text: 'buy your ticket!' };
			return { text: String(crew.flame.streak), flame: true };
		}
		if (me.pastCrews.some((p) => p.status === 'made_it')) return { text: 'you made it!' };
		if (done || !anyOpen) return null;
		return { text: 'start a crew!' };
	});

	const spotlight = $derived(
		!seen && !openWindow && !!me && !crew && me.pastCrews.length === 0 && anyOpen && !done,
	);

	// the biggest discount you can still sign up for
	const mostOff = $derived(Math.max(0, ...(me?.tiers ?? []).filter((t) => t.signupOpen).map((t) => t.discountHours)));

	// how many fish to draw filled in: everyone in the crew, or all three
	// when there's no crew yet (it's an invitation)
	const filled = $derived(crew ? crew.members.length : 3);

	function readSeen() {
		try {
			return localStorage.getItem(SEEN_KEY) === '1';
		} catch {
			return false;
		}
	}

	function markSeen() {
		seen = true;
		if (DEMO) return;
		try {
			localStorage.setItem(SEEN_KEY, '1');
		} catch {
			// storage blocked: it stays hidden for this visit
		}
	}

	// Whoever has opened the crew window, from an invite link say, has met
	// crews already.
	$effect(() => {
		if (openWindow === 'crew') markSeen();
	});

	// "not now", Escape or a click on the dimming: the tile glides from the
	// middle of the screen back to its corner, where browsers can animate it
	// (view transitions); elsewhere it just moves.
	function dismiss() {
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!document.startViewTransition || reduced) {
			markSeen();
			return;
		}
		document.startViewTransition(async () => {
			markSeen();
			await tick();
		});
	}

	function open(e: MouseEvent) {
		markSeen();
		onopen(e);
	}

	function onKeydown(e: KeyboardEvent) {
		if (spotlight && e.key === 'Escape') dismiss();
	}

	onMount(() => {
		crewStore.load();
		return pollWhileVisible(() => crewStore.load(true), POLL_MS);
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if spotlight}
	<!-- dims everything but the tile; a click anywhere on it dismisses -->
	<button type="button" class="dim tk-plain" aria-label="Dismiss" tabindex="-1" onclick={dismiss}></button>
{/if}

<div class="crew-tile" class:lit={spotlight}>
	{#if spotlight}
		<div class="callout" role="status">
			<p class="callout-head">get a discount on the ticket to Japan</p>
			<p>
				team up with 1 or 2 friends. if you all get your tickets in time, you each get up to {mostOff} hours off. if
				not, you each get a <span class="keep">{me?.fineHours}-hour fine</span>
			</p>
			<div class="callout-actions">
				<a href="/app?window=crew" class="tk-button show-me" onclick={open}>show me</a>
				<button type="button" class="tk-plain" onclick={dismiss}>not now</button>
			</div>
		</div>
	{:else if bubble}
		<p class="bubble" class:flame={bubble.flame}>
			{#if bubble.flame}
				<Flame lit={crew?.flame.litToday ?? false} />
				<span class="sr-only">crew flame:</span>
				{bubble.text}<span class="sr-only"> days</span>
			{:else}
				{bubble.text}
			{/if}
		</p>
	{/if}

	<a href="/app?window=crew" class="tile" onclick={open}>
		<span class="art"><CrewArt {filled} /></span>
		<span class="label">crew</span>
	</a>
</div>

<style>
	/* In the dashboard's top-right column, under the song CD. Over the scene,
	   under any window. view-transition-name lets the browser glide it from
	   the middle back here when the spotlight is dismissed. */
	.crew-tile {
		--tile: clamp(80px, 7.5vw, 120px);
		position: relative;
		z-index: 2;
		width: var(--tile);
		view-transition-name: crew-tile;
	}

	/* The spotlight: big, in the middle of the screen (a little above centre,
	   to leave room for the callout under it), above the dimming. */
	.crew-tile.lit {
		--tile: clamp(130px, 15vw, 190px);
		--callout: min(520px, calc(100vw - 24px));
		/* the callout's padding and border, left and right */
		--callout-edge: 52px;
		position: fixed;
		top: 40%;
		left: 50%;
		translate: -50% -50%;
		z-index: 21;
	}

	/* tk-plain keeps the theme from drawing a button box; :global(.tk) beats
	   its background. Fixed, since the tile's column is only as big as the
	   corner. */
	:global(.tk) .dim {
		position: fixed;
		inset: 0;
		z-index: 20;
		margin: 0;
		padding: 0;
		border: 0;
		background: rgb(0 40 70 / 0.55);
		cursor: default;
		animation: fade-in 260ms ease;
	}

	/* the drawn square with a tan outline, like the song CD's box. A link, so
	   it can open in a new tab like the sidebar's. */
	.tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		width: 100%;
		color: inherit;
		text-decoration: none;
		cursor: var(--cursor-hand);
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.art {
		position: relative;
		display: block;
		width: var(--tile);
		height: var(--tile);
		padding: 7px;
		box-sizing: border-box;
		background: #fffaf0;
		border: 7px solid #cd9856;
		border-radius: 16px 13px 15px 17px / 15px 17px 13px 16px;
		box-shadow: 0 6px 14px rgb(0 40 70 / 0.28);
		overflow: hidden;
	}

	.art :global(svg) {
		border-radius: 8px 6px 7px 9px / 7px 9px 6px 8px;
	}

	/* the name under it, white with the sidebar's beige outline */
	.label {
		font: clamp(24px, 2.2vw, 34px) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow:
			0 2px 0 #c9975a,
			0 0 6px rgb(0 40 70 / 0.45);
	}

	.tile:hover,
	.tile:focus-visible {
		transform: scale(1.06);
	}

	.tile:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 4px;
		border-radius: 14px;
	}

	/* a wiggle while it's the one thing lit up */
	.lit .tile {
		animation: wiggle 1.6s ease-in-out infinite;
	}

	/* The speech bubble left of the tile (the CD is above it), its tail
	   pointing right at it. Placed on its own, so the tile stays put whatever
	   the bubble says. */
	.bubble,
	.callout {
		position: absolute;
		right: calc(100% + 16px);
		/* a little under the middle, clear of the open song player */
		top: calc(var(--tile) * 0.62);
		translate: 0 -50%;
		margin: 0;
		background: #fffaf0;
		border: 4px solid #cd9856;
		border-radius: 14px 12px 13px 15px / 13px 15px 12px 14px;
		color: #5b4630;
		filter: drop-shadow(0 4px 8px rgb(0 40 70 / 0.25));
		user-select: text;
	}

	.bubble {
		padding: 7px 14px 4px;
		font: 20px / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		white-space: nowrap;
		animation: bob 2.8s ease-in-out infinite;
	}

	.bubble.flame {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 24px;
		font-variant-numeric: tabular-nums;
	}

	.bubble::after,
	.callout::after {
		content: '';
		position: absolute;
		right: -12px;
		top: 50%;
		width: 16px;
		height: 16px;
		background: #fffaf0;
		border: 4px solid #cd9856;
		border-top: 0;
		border-left: 0;
		transform: translateY(-50%) rotate(-45deg);
	}

	/* The spotlight's callout: wider, with a heading and two buttons, centred
	   under the big tile, its tail pointing up at it. */
	.callout {
		right: auto;
		top: calc(100% + 22px);
		left: 50%;
		translate: -50% 0;
		width: var(--callout);
		box-sizing: border-box;
		padding: 18px calc(var(--callout-edge) / 2 - 4px) 16px;
		font: 20px / 1.25 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		animation: pop-in 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.callout::after {
		right: auto;
		top: -12px;
		left: 50%;
		transform: translateX(-50%) rotate(-135deg);
	}

	:global(.tk) .callout p {
		margin: 0 0 8px;
		text-wrap: pretty;
	}

	/* "2-hour" doesn't break at its hyphen */
	.keep {
		white-space: nowrap;
	}

	/* Always on one line, as big as the box has room for: its words are just
	   under 16 times as wide as their font size. */
	:global(.tk) .callout .callout-head {
		margin-bottom: 8px;
		font-size: calc((var(--callout) - var(--callout-edge)) / 16.1);
		line-height: 1.05;
		white-space: nowrap;
	}

	.callout-actions {
		display: flex;
		align-items: center;
		gap: 4px 20px;
	}

	/* the crew window's button (CrewWindow.svelte, .cta) */
	:global(.tk) .callout-actions .show-me {
		--box-fill: #f6b93b;
		--box-shadow: 0 0 0 transparent;
		margin: 6px 0 0;
		padding: 13px 24px 9px;
		font: 24px / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #4a2900;
	}

	:global(.tk) .callout-actions .show-me::before {
		border: 5px solid #c47d12;
		border-radius: 2px;
		transform: none;
	}

	:global(.tk) .callout-actions .show-me:hover {
		filter: none;
		transform: scale(1.04);
	}

	:global(.tk) .callout-actions .tk-plain {
		margin: 6px 0 0;
		font: inherit;
		color: #5b4630;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@keyframes bob {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-4px);
		}
	}

	@keyframes wiggle {
		0%,
		100% {
			transform: rotate(0);
		}
		20% {
			transform: rotate(-4deg) scale(1.04);
		}
		40% {
			transform: rotate(4deg) scale(1.04);
		}
		60% {
			transform: rotate(0) scale(1);
		}
	}

	@keyframes pop-in {
		from {
			opacity: 0;
			transform: translateY(8px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}

	/* a phone keeps the tile a little smaller in its corner */
	@media (max-width: 760px) {
		.crew-tile:not(.lit) {
			--tile: 72px;
		}
	}

	/* nearly the whole width, so the heading's one line is as big as it can be */
	@media (max-width: 560px) {
		.crew-tile.lit {
			--callout: calc(100vw - 16px);
			--callout-edge: 38px;
		}

		.callout {
			font-size: min(18px, 4.6vw);
		}
	}

	/* No room for the callout under the tile on a short, wide screen (a phone
	   held sideways), so it goes beside it. */
	@media (max-height: 600px) and (min-width: 600px) {
		.crew-tile.lit {
			--callout: min(520px, calc(100vw - var(--tile) - 50px));
			top: 50%;
			/* the two of them centred together */
			left: calc(50% - (var(--callout) + 26px) / 2);
		}

		.crew-tile.lit .callout {
			top: 50%;
			left: calc(100% + 26px);
			translate: 0 -50%;
		}

		.crew-tile.lit .callout::after {
			top: 50%;
			left: -12px;
			transform: translateY(-50%) rotate(135deg);
		}
	}

	/* the glide back to the corner (see dismiss()) */
	:global(::view-transition-group(crew-tile)) {
		animation-duration: 520ms;
		animation-timing-function: cubic-bezier(0.34, 1.3, 0.64, 1);
	}

	@media (prefers-reduced-motion: reduce) {
		.tile {
			transition: none;
		}

		.bubble,
		.callout,
		.dim,
		.lit .tile {
			animation: none;
		}
	}
</style>
