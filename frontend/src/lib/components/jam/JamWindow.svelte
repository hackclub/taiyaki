<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import { api, type components } from '#lib/api/index.ts';
	import JamInfo from './JamInfo.svelte';
	import JamGallery from './JamGallery.svelte';
	import JamEntryTab from './JamEntryTab.svelte';
	import JamDemoPanel from './JamDemoPanel.svelte';
	import { get } from 'svelte/store';
	import { act, build, DEMO_DATES, demoState, SCENARIOS, type DemoAction } from './jam-demo.ts';

	type Status = components['schemas']['JamStatus'];
	type Entry = components['schemas']['JamGalleryEntry'];
	type Tab = 'info' | 'gallery' | 'enter';

	// The jam's own window: what the jam is (the info tab, which opens first,
	// the same as the "psst click me" pop-up), entering one of your shipped
	// jam projects, and the gallery (JamGallery.svelte), where once
	// submissions close the people who entered rate every game 1–5 in fun,
	// art and theme. You only ever see your own stars; the totals are
	// revealed at closing ceremonies. See docs/game-jam.md.

	// Local testing only: /app?window=jam&jamdemo shows a made-up jam, with a
	// side panel (JamDemoPanel.svelte) for picking any moment of it, all kept
	// in the page (jam-demo.ts). Never in a production build.
	const demo = import.meta.env.DEV && page.url.searchParams.has('jamdemo');

	const TITLE = 'Taiyaki’s Jam to Japan';

	let status = $state<Status | null>(null);
	let entries = $state<Entry[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let tab = $state<Tab>(demo ? 'gallery' : 'info');

	const phase = $derived(status?.phase ?? 'before');
	// The gallery and entering are announced at the kickoff call, so until
	// the jam starts (or while the status is loading) only the info tab shows.
	const launched = $derived(!!status && phase !== 'before');

	function when(iso: string | undefined) {
		if (!iso) return '';
		return (
			new Date(iso).toLocaleString('en-US', {
				timeZone: 'America/New_York',
				weekday: 'short',
				month: 'short',
				day: 'numeric',
				hour: 'numeric',
				minute: '2-digit',
			}) + ' ET'
		);
	}

	const phaseLine = $derived.by(() => {
		const d = status?.dates;
		switch (phase) {
			case 'before':
				return `the jam starts ${when(d?.jamStart)}`;
			case 'submissions':
				return `submissions close ${when(d?.submissionsClose)}, then voting opens`;
			case 'voting':
				return `voting ends ${when(d?.votingEnd)}`;
			default:
				return `voting's over! results at closing ceremonies, ${when(d?.closingCeremonies)}`;
		}
	});

	// Demo mode: the moment of the jam picked in the side panel, built in the
	// page with no server (jam-demo.ts). Buttons change `world`, then the
	// window is rebuilt from it.
	// The world is kept in a shared store (jam-demo.ts) so the dashboard's
	// join-request notes see the same one.
	const scenarioId = $derived($demoState?.id ?? '');

	$effect(() => {
		if (!demo || !$demoState) return;
		({ status, entries } = build($demoState.world, DEMO_DATES));
		loading = false;
		error = null;
	});

	function pickScenario(id: string) {
		const s = SCENARIOS.find((x) => x.id === id);
		if (!s) return;
		const world = s.world();
		demoState.set({ id, world });
		tab = world.phase === 'before' ? 'info' : world.phase === 'submissions' ? 'enter' : 'gallery';
	}

	function demoAction(action: DemoAction) {
		const current = get(demoState);
		if (!current) return null;
		const match = act(current.world, action);
		demoState.set(current);
		return match;
	}

	async function load() {
		if (demo) {
			const current = get(demoState);
			if (current) demoState.set(current);
			else pickScenario('vote-none');
			return;
		}
		loading = true;
		error = null;
		const [s, g] = await Promise.all([api.GET('/api/jam/status'), api.GET('/api/jam/entries')]);
		if (!s.data || !g.data) {
			error = "couldn't load the jam, try again in a bit";
		} else {
			status = s.data;
			entries = g.data;
		}
		loading = false;
	}

	onMount(load);

	function openWindow(e: MouseEvent, state: App.PageState) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', state);
	}

</script>

<div class="jam-window">
	<!-- each letter hops up on its own when you hover it, like the pop-up's
	     title; words stay whole so the title only wraps between them -->
	<h1 class="title" aria-label={TITLE}>
		{#each TITLE.split(' ') as word, w (w)}
			{#if w > 0}{' '}{/if}<span class="word" aria-hidden="true"
				>{#each word as letter, l (l)}<span class="letter" data-text={letter}>{letter}</span>{/each}</span
			>
		{/each}
	</h1>
	{#if status}
		<p class="phase tk-tag">{phaseLine}</p>
	{/if}

	{#if launched}
		<div class="tabs" role="tablist" aria-label="Jam">
			<button type="button" role="tab" aria-selected={tab === 'info'} class:active={tab === 'info'} onclick={() => (tab = 'info')}
				>info</button
			>
			<button type="button" role="tab" aria-selected={tab === 'gallery'} class:active={tab === 'gallery'} onclick={() => (tab = 'gallery')}
				>gallery</button
			>
			<button type="button" role="tab" aria-selected={tab === 'enter'} class:active={tab === 'enter'} onclick={() => (tab = 'enter')}
				>your entry</button
			>
		</div>
	{/if}

	{#if tab === 'info' || !launched}
		<!-- the "psst click me" pop-up's content; needs nothing from the server -->
		<JamInfo phase={status?.phase ?? null} showTab={(t) => (tab = t)} {openWindow} />
	{:else if loading && !status}
		<p class="tk-muted">loading…</p>
	{:else if error}
		<p class="tk-card" role="alert">{error}</p>
	{:else if status && tab === 'enter'}
		{#key scenarioId}
			<JamEntryTab {status} {entries} {demo} {when} {openWindow} reload={load} demoAction={demo ? demoAction : undefined} />
		{/key}
	{:else if status}
		{#key scenarioId}
			<JamGallery {entries} {status} {demo} {openWindow} {when} />
		{/key}
	{/if}
</div>

{#if demo}
	<JamDemoPanel current={scenarioId} onpick={pickScenario} />
{/if}

<style>
	/* Headings normally draw their white outline as one copy of the whole
	   title behind it (theme.css). Here each letter moves on its own, so each
	   draws its own outline instead, and the whole-title copy is turned off.
	   The same as the pop-up's title (JamPopup.svelte). */
	h1.title::before {
		content: none;
	}

	.word {
		white-space: nowrap;
	}

	.letter {
		position: relative;
		display: inline-block;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* behind every letter's fill (z-index -1 in the heading), like theme.css */
	.letter::before {
		content: attr(data-text);
		position: absolute;
		inset: 0;
		z-index: -1;
		font-family: var(--font-taiyaki-outline), var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		-webkit-text-stroke: 12px #fff;
		pointer-events: none;
	}

	.letter:hover {
		transform: translateY(-0.14em);
	}

	@media (prefers-reduced-motion: reduce) {
		.letter {
			transition: none;
		}

		.letter:hover {
			transform: none;
		}
	}

	/* The theme's white "ghost" buttons (withdraw, decline, leave team, all
	   games, the arrows…) are milk-bread tan in the jam, with the crisp
	   taiyaki edge as their shadow. Hovering lightens them and lifts them a
	   little. Only inside the jam window; the rest of the site keeps white. */
	.jam-window :global(.tk-button--ghost) {
		--box-fill: #e2b979;
		--box-shadow: -6px 5px 0 #c59960;
		color: #fff;
		text-shadow: -2px 1px 0 #b0844b;
		transition: transform 160ms ease;
	}

	.jam-window :global(.tk-button--ghost:not(:disabled):hover),
	.jam-window :global(.tk-button--ghost:not(:disabled):focus-visible) {
		--box-fill: #efd3a6;
		filter: drop-shadow(var(--box-shadow));
		transform: translateY(-2px);
	}

	@media (prefers-reduced-motion: reduce) {
		.jam-window :global(.tk-button--ghost) {
			transition: none;
		}

		.jam-window :global(.tk-button--ghost:not(:disabled):hover) {
			transform: none;
		}
	}

	.phase {
		margin: -6px 0 20px;
		font-size: 19px;
	}

	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 16px 28px;
		margin-bottom: 28px;
	}

	/* the same drawn tabs as explore: the theme draws the box, these set colours */
	.tabs button {
		margin: 0;
		padding: 8px 24px 4px;
		font-size: 24px;
		--box-fill: #fff;
		--box-shadow: 0 0 0 transparent;
		color: var(--ink);
		transition: transform 160ms ease;
	}

	.tabs button.active {
		--box-fill: var(--sky-deep);
		--box-shadow: -6px 5px 0 var(--sky);
		color: var(--sky-pale);
	}

	/* the same hover as the jam's buttons: a little lift, and a lighter fill
	   (a warm cream for the white tabs, a brighter blue for the open one) */
	.tabs button:hover,
	.tabs button:focus-visible {
		--box-fill: #fbefd9;
		filter: drop-shadow(var(--box-shadow));
		transform: translateY(-2px);
	}

	.tabs button.active:hover,
	.tabs button.active:focus-visible {
		--box-fill: var(--sky-deep);
		filter: drop-shadow(var(--box-shadow)) brightness(1.12);
	}

	@media (prefers-reduced-motion: reduce) {
		.tabs button {
			transition: none;
		}

		.tabs button:hover {
			transform: none;
		}
	}

</style>
