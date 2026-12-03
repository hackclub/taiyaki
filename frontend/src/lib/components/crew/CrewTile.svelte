<script lang="ts">
	import { onMount } from 'svelte';
	import { crewStore } from '#lib/store/crewCache.ts';
	import { pollWhileVisible } from '#lib/perf.ts';
	import CrewArt from './CrewArt.svelte';
	import Flame from './Flame.svelte';

	// The dashboard's crew tile: its own square in the sky, apart from the
	// sidebar, with a speech bubble over it saying where your crew is at. The
	// first time someone sees it while they could start a crew, everything else
	// dims and a callout points at it, until they open it or dismiss it.
	let { onopen, windowOpen }: { onopen: (e: MouseEvent) => void; windowOpen: boolean } = $props();

	const POLL_MS = 5 * 60_000;
	const SEEN_KEY = 'crew.spotlightSeen';

	let seen = $state(readSeen());

	const me = $derived($crewStore);
	const crew = $derived(me?.crew ?? null);
	const anyOpen = $derived(!!me?.tiers.some((t) => t.signupOpen));
	// already shipped 75 hours: a crew can't take them further, so no nudging
	const done = $derived(!!me && me.you.shippedHours >= me.targetHours);

	const bubble = $derived.by((): { text: string; flame?: boolean } | null => {
		if (!me) return null;
		if (crew) {
			if (crew.status === 'forming') return { text: 'invite a crewmate!' };
			if (crew.status === 'active') return { text: String(crew.flame.streak), flame: true };
			return null;
		}
		const last = me.pastCrews[0];
		if (last?.status === 'made_it') return { text: 'you made it!' };
		if (last?.status === 'waiting') return { text: 'in review…' };
		if (me.queue) return { text: 'finding your crew…' };
		if (done || !anyOpen) return null;
		return { text: 'start a crew!' };
	});

	const spotlight = $derived(
		!seen && !windowOpen && !!me && !crew && !me.queue && me.pastCrews.length === 0 && anyOpen && !done,
	);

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
		try {
			localStorage.setItem(SEEN_KEY, '1');
		} catch {
			// storage blocked: it stays hidden for this visit
		}
	}

	function open(e: MouseEvent) {
		markSeen();
		onopen(e);
	}

	function onKeydown(e: KeyboardEvent) {
		if (spotlight && e.key === 'Escape') markSeen();
	}

	onMount(() => {
		crewStore.load();
		return pollWhileVisible(() => crewStore.load(true), POLL_MS);
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if spotlight}
	<!-- dims everything but the tile; a click anywhere on it dismisses -->
	<button type="button" class="dim tk-plain" aria-label="Dismiss" tabindex="-1" onclick={markSeen}></button>
{/if}

<div class="crew-tile" class:lit={spotlight}>
	{#if spotlight}
		<div class="callout" role="status">
			<p class="callout-head">new: crews!</p>
			<p>
				Team up with 1 or 2 friends. If you all ship 75 hours by a date, you each get hours off your ticket.
			</p>
			<div class="callout-actions">
				<a href="/app?window=crew" class="tk-button tk-button--grass" onclick={open}>show me</a>
				<button type="button" class="tk-plain" onclick={markSeen}>not now</button>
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
	/* In the sky, left of centre, clear of the sidebar's pop-out labels and
	   under the "link Hackatime" note. Over the scene, under any window. */
	.crew-tile {
		--tile: clamp(88px, 8.5vw, 136px);
		position: absolute;
		left: clamp(150px, 36vw, 760px);
		top: clamp(170px, 24svh, 260px);
		z-index: 2;
		width: var(--tile);
	}

	/* above the dimming while the spotlight is on */
	.crew-tile.lit {
		z-index: 21;
	}

	/* tk-plain keeps the theme from drawing a button box; :global(.tk) beats
	   its background */
	:global(.tk) .dim {
		position: absolute;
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
		transform: rotate(-1deg);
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
		transform: scale(1.06) rotate(1deg);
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

	/* The speech bubble over the tile, its tail pointing down at it. Placed
	   on its own, so the tile stays put whatever the bubble says. */
	.bubble,
	.callout {
		position: absolute;
		bottom: calc(100% + 16px);
		left: 50%;
		translate: -50% 0;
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
		left: 50%;
		bottom: -12px;
		width: 16px;
		height: 16px;
		background: #fffaf0;
		border: 4px solid #cd9856;
		border-top: 0;
		border-left: 0;
		transform: translateX(-50%) rotate(45deg);
	}

	/* The spotlight's callout: wider, with a heading and two buttons, beside
	   the tile (there isn't room above it on a short screen), its tail
	   pointing left at it. */
	.callout {
		bottom: auto;
		top: 50%;
		left: calc(100% + 22px);
		translate: 0 -50%;
		width: min(320px, calc(100vw - 24px));
		padding: 14px 18px 4px;
		font-size: 17px;
		line-height: 1.25;
		animation: pop-in 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.callout::after {
		left: -12px;
		top: 50%;
		bottom: auto;
		transform: translateY(-50%) rotate(135deg);
	}

	:global(.tk) .callout p {
		margin: 0 0 8px;
	}

	:global(.tk) .callout .callout-head {
		margin-bottom: 4px;
		font-size: 26px;
		line-height: 1;
		color: #b07a3a;
	}

	.callout-actions {
		display: flex;
		align-items: center;
		gap: 4px 14px;
	}

	:global(.tk) .callout-actions .tk-button {
		margin: 4px 0 14px 6px;
		font-size: 20px;
	}

	:global(.tk) .callout-actions .tk-plain {
		margin: 0 0 10px;
		font-size: 17px;
		color: #9a7a52;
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

	/* On a phone the sidebar is small and nothing hovers, so the tile sits in
	   the open sky right of it, below the song CD. */
	@media (max-width: 760px) {
		.crew-tile {
			--tile: 84px;
			left: clamp(140px, 42vw, 300px);
			top: 300px;
		}

		/* no room beside it, so the callout drops under the tile, centred on
		   the screen, without a tail */
		.callout {
			position: fixed;
			top: 430px;
			left: 50%;
			translate: -50% 0;
		}

		.callout::after {
			display: none;
		}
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
