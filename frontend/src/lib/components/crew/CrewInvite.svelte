<script lang="ts">
	import type { Snippet } from 'svelte';
	import { errorText } from '#lib/store/crewCache.ts';
	import {
		anyModeOpen,
		day,
		list,
		nameOf,
		needsHackatime,
		saidNo,
		type CrewMe,
		type CrewServer,
		type Invite,
	} from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewEquation from './CrewEquation.svelte';
	import HopText from './HopText.svelte';
	import pointing from '#lib/assets/jam/doodle-shocked.png?w=218;109&enhanced';

	// What an invite link or code opens: who's in the crew and what you'd be
	// signing up for, before joining it.
	let {
		code,
		me,
		busy,
		refused,
		server,
		hackatime,
		onjoin,
		onstartown,
	}: {
		code: string;
		me: CrewMe;
		busy: boolean;
		/** the server's no, if you tried to join */
		refused: string | null;
		server: CrewServer;
		/** the button for linking Hackatime, in place of "join the crew" */
		hackatime: Snippet;
		onjoin: () => void;
		onstartown: () => void;
	} = $props();

	let invite = $state<Invite | null>(null);
	// no crew has that code, or it couldn't be loaded and is worth another try
	let error = $state<{ text: string; retry: boolean } | null>(null);

	function load(wanted: string) {
		invite = null;
		error = null;
		const retry = { text: "couldn't load that crew", retry: true };
		server
			.invite(wanted)
			.then(({ data, error: err, response }) => {
				if (wanted !== code) return;
				if (data) invite = data;
				else error = saidNo(response) ? { text: errorText(err, "Couldn't find that crew."), retry: false } : retry;
			})
			.catch(() => {
				if (wanted === code) error = retry;
			});
	}

	$effect(() => load(code));

	// why nobody can join this one any more, if so
	const shut = $derived.by(() => {
		if (!invite) return null;
		if (invite.status === 'made_it') return 'they already made it, so nobody new can join';
		if (invite.members.length === 0) return 'this crew has broken up';
		if (invite.full) return 'this crew is already full';
		return invite.tier.signupOpen ? null : `signup for ${invite.tier.name} mode has closed`;
	});
	// or why you can't
	const no = $derived(shut ?? refused);
	const linkFirst = $derived(needsHackatime(me));
	// linking Hackatime is on the opening page too
	const canStart = $derived(anyModeOpen(me) && (!me.you.blockedReason || linkFirst));
	// this invite goes nowhere, so starting your own is the thing to do
	const deadEnd = $derived(!!no || (!!error && !error.retry));
</script>

<h1 aria-label="Crew"><HopText text="Crew" /></h1>

<div class="invite" data-mode={invite?.tier.key}>
	{#if invite}
		<CrewBackdrop />
		{#if invite.members.length}
			<div class="equation-room"><CrewEquation friends={invite.members} alone={!!no} /></div>
		{:else}
			{@render doodle()}
		{/if}
		<p class="who">
			{no ? 'you were invited to' : `${list(invite.members.map(nameOf))} want${invite.members.length === 1 ? 's' : ''} you in`}
		</p>
		<h2 class="crew-name" aria-label={invite.name}><HopText text={invite.name} /></h2>
		{#if no}
			<p class="problem" role={shut ? undefined : 'alert'}>{no}</p>
		{:else}
			<p class="deal">
				it's on {invite.tier.name} mode: if you all ship {invite.tier.targetHours} hours by
				{day(invite.tier.deadline)}, you each get {invite.tier.discountHours} hours off your ticket. if not, you each get
				a {me.fineHours}-hour fine
				<span class="zone">(that's midnight, New York time)</span>
			</p>
			{#if linkFirst}
				{@render hackatime()}
			{:else if me.you.blockedReason}
				<p class="problem">{me.you.blockedReason}</p>
			{:else}
				<button type="button" class="cta" disabled={busy} onclick={onjoin}>join the crew</button>
				<p class="fine">you can only leave in your first {me.leaveHours} hours. your crew can see your hours</p>
			{/if}
		{/if}
	{:else if error}
		{#if !error.retry}{@render doodle()}{/if}
		<p class="problem" role="alert">{error.text}</p>
		{#if error.retry}
			<button type="button" class="cta" onclick={() => load(code)}>try again</button>
		{/if}
	{:else}
		<p class="who">finding your crew…</p>
	{/if}
	{#if canStart && deadEnd}
		<button type="button" class="cta" onclick={onstartown}>start my own crew</button>
	{:else if canStart && (invite || error)}
		<button type="button" class="tk-plain link" onclick={onstartown}>start my own instead</button>
	{/if}
</div>

{#snippet doodle()}
	<span class="doodle" aria-hidden="true"><enhanced:img src={pointing} sizes="150px" alt="" /></span>
{/snippet}

<style>
	.invite {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	.who {
		margin: clamp(20px, 2.6vw, 34px) 0 10px;
		font-size: clamp(22px, 2.4vw, 32px);
		line-height: 1.2;
	}

	.deal {
		max-width: 27em;
		margin: 14px 0 clamp(18px, 2.2vw, 28px);
		font-size: clamp(20px, 2vw, 26px);
		line-height: 1.3;
		text-wrap: balance;
	}

	.zone {
		display: block;
		font-size: 0.8em;
	}

	/* not the theme's red italics when it's an alert */
	.invite .problem {
		max-width: 26em;
		margin: 16px 0 20px;
		font-size: clamp(22px, 2.3vw, 30px);
		font-style: normal;
		line-height: 1.25;
		color: inherit;
		text-wrap: balance;
	}

	.doodle {
		width: clamp(110px, 12vw, 150px);
	}

	.doodle enhanced\:img {
		display: block;
		width: 100%;
		height: auto;
	}

	.invite > .link {
		margin-top: 12px;
	}

	/* clear of the window's x */
	@media (max-width: 560px) {
		.equation-room {
			margin-top: 12px;
		}
	}
</style>
