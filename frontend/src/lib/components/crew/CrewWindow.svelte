<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { crewFailed, crewStore, errorText } from '#lib/store/crewCache.ts';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import JamDemoPanel from '#lib/components/jam/JamDemoPanel.svelte';
	import CrewHome from './CrewHome.svelte';
	import CrewInvite from './CrewInvite.svelte';
	import CrewStart from './CrewStart.svelte';
	import HopText from './HopText.svelte';
	import { crewServer, saidNo, type CrewMe, type Result } from './crew.ts';
	import { CODE, CREW_DEMO, demoBuy, demoLink, demoServer, pickDemo, SCENARIOS } from './crew-demo.ts';

	// Everything about crews: starting one (CrewStart), an invite before you
	// join it (CrewInvite) and your crew once you're in one (CrewHome). This
	// holds what they share: talking to the server, messages and the look. The
	// rules live in the backend (crew/crew-rules.ts); this only shows them.
	let { code = null }: { code?: string | null } = $props();

	// Local testing only: ?crewdemo swaps the server for sample crews and adds
	// the jam's side panel, for jumping to any state (crew-demo.ts). DEV is
	// false in a production build, which then leaves all of that out.
	const DEMO = import.meta.env.DEV && CREW_DEMO;
	const server = DEMO ? demoServer : crewServer;

	const me = $derived($crewStore);

	let busy = $state(false);
	let error = $state<string | null>(null);
	let note = $state<string | null>(null);
	// the server's no to joining the invite you're looking at, shown on it
	let refused = $state<string | null>(null);

	// The invite being looked at: the link's, one typed in, or none once
	// you've joined it or chosen to start your own instead.
	// svelte-ignore state_referenced_locally
	let invite = $state(code);
	const invitedTo = (crewCode: string) => invite?.toLowerCase() === crewCode.toLowerCase();

	// an invite to another crew only works once you've left this one, if you still can
	const waiting = $derived(!!invite && !!me?.crew && me.crew.status !== 'made_it' && !invitedTo(me.crew.inviteCode));
	const message = $derived.by(() => {
		if (note || !waiting || DEMO) return note;
		return me?.crew?.canLeave
			? "you're already in a crew. leave it first to join a different one"
			: "you're already in a crew, so you can't join a different one";
	});

	const view = $derived(me?.crew ? 'home' : invite ? 'invite' : 'start');

	// which sample state the ?crewdemo panel has picked
	let scenario = $state('new');

	function pickScenario(id: string) {
		const s = pickDemo(id);
		scenario = s.id;
		look(s.invite ? CODE : null);
		crewStore.load(true);
	}

	onMount(() => {
		crewStore.load(true);
	});

	// linked in the other tab: you can start or join a crew now
	let linked = $state(false);
	$effect(() => {
		if (linked) crewStore.load(true);
	});

	function clear() {
		error = note = refused = null;
	}

	/** Opens an invite, or the opening page with none. */
	function look(crewCode: string | null) {
		clear();
		invite = crewCode;
	}

	// messages go away by themselves, errors a little later
	$effect(() => {
		if (!note && !error) return;
		const timer = setTimeout(() => (note = error = null), error ? 12_000 : 6000);
		return () => clearTimeout(timer);
	});

	// Runs a crew action. Each answers with your whole crew state, which
	// replaces what the tile and this window show. When it doesn't work, that
	// may be because what's on screen is out of date, so it's loaded again.
	async function act(run: () => Result<CrewMe>, done?: string, onrefused?: (text: string) => void) {
		if (busy) return false;
		busy = true;
		clear();
		try {
			const { data, error: err, response } = await run();
			if (data) {
				crewStore.set(data);
				note = done ?? null;
				return true;
			}
			const text = errorText(err, 'Something went wrong. Try again?');
			if (onrefused && saidNo(response)) onrefused(text);
			else error = text;
		} catch {
			error = "Couldn't reach Taiyaki. Try again?";
		} finally {
			busy = false;
		}
		crewStore.load(true);
		return false;
	}

	async function join() {
		const wanted = invite!;
		const ok = await act(
			() => server.join(wanted),
			"you're in!",
			(text) => (refused = text),
		);
		if (ok) invite = null;
	}

	async function leave() {
		const left = me!.crew!.inviteCode;
		// back to the opening page, or to another crew's invite if you have one
		if ((await act(() => server.leave(), 'you left the crew')) && invitedTo(left)) invite = null;
	}

	// the shop's ticket, over this window, so going back returns here
	function buy(e: MouseEvent) {
		if (!me || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		if (DEMO) act(demoBuy);
		else pushState('', { window: 'shop-item', itemId: me.ticketItemId });
	}

	// Going from one view to another starts it from the top, for the keyboard
	// and screen readers too. The first one leaves focus on the window.
	let arrived = false;
	function arrive(node: HTMLElement) {
		if (arrived) {
			node.closest('.crew-ui')!.parentElement!.scrollTop = 0;
			const heading = node.querySelector('h1');
			heading?.setAttribute('tabindex', '-1');
			heading?.focus({ preventScroll: true });
		}
		arrived = true;
	}

	// Messages sit on the window's bottom edge, outside the part that scrolls,
	// so they never move or cover what's in it (like the jam's demo panel,
	// they move themselves into the dialog).
	function ontoFrame(node: HTMLElement) {
		node.closest('dialog')?.append(node);
	}
</script>

<!-- instead of the big button, while Hackatime isn't linked. It opens in a new
     tab, so this window and the invite in it are still here afterwards. -->
{#snippet hackatime()}
	<div class="hackatime">
		{#if DEMO}
			<button type="button" class="cta" onclick={() => act(demoLink)}>link hackatime</button>
		{:else}
			<HackatimeLinkButton bind:linked label="link hackatime" linkedLabel="hackatime linked!" buttonClass="cta" />
		{/if}
		<p class="fine">so your crew can see your hours</p>
	</div>
{/snippet}

<div class="crew-ui">
	{#if me}
		{#key `${scenario} ${view}`}
			<div {@attach arrive}>
				{#if me.crew}
					<CrewHome
						{me}
						crew={me.crew}
						{busy}
						onrename={(name) => act(() => server.rename(name))}
						onremove={(id) => act(() => server.remove(id))}
						onleave={leave}
						onbuy={buy}
						onover={() => crewStore.load(true)}
						onlocked={() => crewStore.load(true)}
						onclear={clear}
					/>
				{:else if invite}
					<CrewInvite
						code={invite}
						{me}
						{busy}
						{refused}
						{server}
						{hackatime}
						onjoin={join}
						onstartown={() => look(null)}
					/>
				{:else}
					<CrewStart
						{me}
						{busy}
						{hackatime}
						onstart={(mode) => act(() => server.start(mode), 'crew started! now invite a friend')}
						oncode={look}
						onclear={clear}
					/>
				{/if}
			</div>
		{/key}
	{:else}
		<h1 aria-label="Crew"><HopText text="Crew" /></h1>
		{#if $crewFailed}
			<p class="failed" role="alert">couldn't load your crew</p>
			<button type="button" class="cta cta--small" onclick={() => crewStore.load(true)}>try again</button>
		{:else}
			<p>loading…</p>
		{/if}
	{/if}
</div>

<!-- always there, empty or not, so screen readers read out what lands in it -->
<div class="toast" {@attach ontoFrame}>
	<div role="status">
		{#if message && !error}<p class="message">{message}</p>{/if}
	</div>
	<div role="alert">
		{#if error}<p class="message bad">{error}</p>{/if}
	</div>
</div>

{#if DEMO}
	<JamDemoPanel current={scenario} onpick={pickScenario} scenarios={SCENARIOS} label="Sample crew states" />
{/if}

<style>
	/* The jam's look (JamInfo.svelte): the handwriting font for everything, in
	   dark brown on the tan window, and flat boxes with thick crisp outlines. */
	.crew-ui {
		--ink: #5c4220;
		position: relative;
		isolation: isolate;
		font-size: 21px;
		line-height: 1.3;
		color: var(--ink);
	}

	/* The three modes, coloured like taiyaki fillings: matcha, custard and red
	   bean. --mode fills boxes, --mode-edge outlines them, --mode-on is text on
	   that fill, and --mode-deep is text in the mode's colour on tan or white. */
	.crew-ui,
	.crew-ui :global([data-mode='medium']) {
		--mode: #f6b93b;
		--mode-edge: #c47d12;
		--mode-on: #4a2900;
		--mode-deep: #8a4a00;
	}

	.crew-ui :global([data-mode='easy']) {
		--mode: #b5c878;
		--mode-edge: #75893b;
		--mode-on: #303d0c;
		--mode-deep: #4b5e1b;
	}

	.crew-ui :global([data-mode='hard']) {
		--mode: #d2412a;
		--mode-edge: #8f210e;
		--mode-on: #fff;
		--mode-deep: #a32913;
	}

	/* the heading on the left, and beside it what the page is about */
	.crew-ui :global(.hero) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		gap: 24px clamp(20px, 3vw, 44px);
	}

	/* HopText draws the outline a letter at a time, so the theme's copy of the
	   whole heading is off */
	.crew-ui :global(h1) {
		margin-bottom: 0.2em;
	}

	.crew-ui :global(h1::before) {
		content: none;
	}

	/* focused when the view changes, but it isn't something to press */
	.crew-ui :global(h1:focus) {
		outline: none;
	}

	/* a crew's name: the h1's look, in its mode's colour */
	.crew-ui :global(.crew-name) {
		position: relative;
		isolation: isolate;
		margin: 0;
		font-size: clamp(38px, 4.4vw, 58px);
		line-height: 1.12;
		color: var(--mode-deep);
		overflow-wrap: anywhere;
	}

	/* The jam's + and =: white, with the frame's tan outline. */
	.crew-ui :global(.sym) {
		font-size: clamp(36px, 4.6vw, 66px);
		line-height: 1;
		color: #fff;
		-webkit-text-stroke: 8px #c59960;
		paint-order: stroke fill;
	}

	/* The big button, in the mode's colour: the jam's RSVP box, growing a
	   little on hover. The theme draws the box (theme.css); .crew-ui makes
	   these win over it. */
	.crew-ui :global(.cta) {
		--box-fill: var(--mode);
		--box-shadow: 0 0 0 transparent;
		margin: 0;
		padding: 0.55em 1.3em 0.42em;
		font: clamp(26px, 2.9vw, 37px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--mode-on);
		white-space: nowrap;
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.crew-ui :global(.cta::before) {
		border: clamp(5px, 0.6vw, 8px) solid var(--mode-edge);
		border-radius: 2px;
		transform: none;
		transition:
			background 200ms ease,
			border-color 200ms ease;
	}

	.crew-ui :global(.cta:not(:disabled):hover) {
		filter: none;
		transform: scale(1.04);
	}

	.crew-ui :global(.cta--small) {
		padding: 0.5em 1em 0.35em;
		font-size: 23px;
	}

	.crew-ui :global(.cta--small::before) {
		border-width: 4px;
	}

	/* the small print under it */
	.crew-ui :global(.fine) {
		margin: 12px 0 0;
		font-size: clamp(17px, 1.5vw, 20px);
		line-height: 1.3;
		text-wrap: balance;
	}

	/* its "finish linking in the new tab" is too long for one line on a phone */
	.hackatime :global(.cta) {
		white-space: normal;
		text-wrap: balance;
	}

	.failed {
		margin: 0 0 16px;
		font-style: normal;
		color: inherit;
	}

	/* text buttons */
	.crew-ui :global(.link) {
		font: inherit;
		color: var(--ink);
		text-decoration-thickness: 2px;
		text-underline-offset: 4px;
	}

	.crew-ui :global(.link:hover) {
		text-decoration-style: wavy;
	}

	.crew-ui :global(:is(button, a):focus-visible) {
		outline: 3px dashed var(--ink);
		outline-offset: 5px;
	}

	/* (as many :not()s as the theme has, to win over it) */
	.crew-ui :global(input:not([type='radio']):not([type='checkbox']):not([type='file'])) {
		margin: 0;
		background: #fff;
		font-style: normal;
	}

	.crew-ui :global(input:not([type='radio']):not([type='checkbox']):not([type='file']):focus) {
		outline: 3px dashed var(--ink);
		outline-offset: 3px;
	}

	/* centred on the drawn frame along the window's bottom edge (18px wide,
	   just outside the dialog's padding box) */
	.toast {
		position: absolute;
		bottom: -9px;
		left: 50%;
		z-index: 3;
		width: max-content;
		max-width: 100%;
		transform: translate(-50%, 50%);
		pointer-events: none;
	}

	.toast .message {
		margin: 0;
		padding: 0.5em 1.1em 0.35em;
		border: 5px solid #c59960;
		border-radius: 2px;
		background: #fff;
		font-size: clamp(19px, 1.8vw, 24px);
		font-style: normal;
		line-height: 1.15;
		text-align: center;
		color: #5c4220;
		overflow-wrap: anywhere;
		text-wrap: balance;
		animation: land 260ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.toast .bad {
		border-color: #8f210e;
		color: #a32913;
	}

	@keyframes land {
		from {
			opacity: 0;
			transform: translateY(10px) scale(0.96);
		}
	}

	@media (max-width: 760px) {
		.crew-ui :global(.hero) {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 560px) {
		.toast .message {
			padding-inline: 0.8em;
			font-size: 17px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.crew-ui :global(.cta) {
			transition: none;
		}

		.crew-ui :global(.cta:not(:disabled):hover) {
			transform: none;
		}

		.toast .message {
			animation: none;
		}
	}
</style>
