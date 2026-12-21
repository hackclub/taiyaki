<script lang="ts">
	import { errorText } from '#lib/store/crewCache.ts';
	import { day, list, nameOf, type CrewMe, type CrewServer, type Invite } from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewEquation from './CrewEquation.svelte';
	import HopText from './HopText.svelte';

	// What an invite link or code opens: who's in the crew and what you'd be
	// signing up for, before joining it.
	let {
		code,
		me,
		busy,
		server,
		onjoin,
		onstartown,
	}: {
		code: string;
		me: CrewMe;
		busy: boolean;
		server: CrewServer;
		onjoin: () => void;
		onstartown: () => void;
	} = $props();

	let invite = $state<Invite | null>(null);
	let error = $state<string | null>(null);

	$effect(() => {
		const wanted = code;
		invite = null;
		error = null;
		server
			.invite(wanted)
			.then(({ data, error: err }) => {
				if (wanted !== code) return;
				if (data) invite = data;
				else error = errorText(err, "Couldn't find that crew.");
			})
			.catch(() => {
				if (wanted === code) error = "Couldn't load that crew. Try again?";
			});
	});

	// why nobody can join this one any more, if so
	const shut = $derived.by(() => {
		if (!invite) return null;
		if (invite.status === 'made_it') return 'they already made it, so nobody new can join';
		if (invite.full) return 'this crew is already full';
		return invite.tier.signupOpen ? null : `signup for ${invite.tier.name} mode has closed`;
	});
	const canStart = $derived(!me.you.blockedReason && me.tiers.some((t) => t.signupOpen));
</script>

<h1 aria-label="Crew"><HopText text="Crew" /></h1>

<div class="invite" data-mode={invite?.tier.key}>
	{#if invite}
		<CrewBackdrop />
		<CrewEquation friends={invite.members} alone={!!shut} />
		<p class="who">
			{shut ? 'you were invited to' : `${list(invite.members.map(nameOf))} want${invite.members.length === 1 ? 's' : ''} you in`}
		</p>
		<h2 class="crew-name" aria-label={invite.name}><HopText text={invite.name} /></h2>
		{#if shut}
			<p class="problem">{shut}</p>
		{:else}
			<p class="deal">
				it's on {invite.tier.name} mode: if everyone has a ticket by {day(invite.tier.deadline)}, you each get a
				{invite.tier.discountHours}-hour discount
			</p>
			{#if me.you.blockedReason}
				<p class="problem">{me.you.blockedReason}</p>
			{:else}
				<button type="button" class="cta" disabled={busy} onclick={onjoin}>join the crew</button>
				<p class="fine">your crew sees your hours and if you have a ticket</p>
			{/if}
		{/if}
	{:else if error}
		<p class="problem">{error}</p>
	{:else}
		<p class="who">finding your crew…</p>
	{/if}
	{#if canStart && (invite || error)}
		<button type="button" class="tk-plain link" onclick={onstartown}>start my own instead</button>
	{/if}
</div>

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

	.problem {
		max-width: 26em;
		margin: 16px 0;
		font-size: clamp(22px, 2.3vw, 30px);
		line-height: 1.25;
	}

	.fine {
		margin: 12px 0 0;
		font-size: clamp(17px, 1.5vw, 20px);
	}

	.invite > .link {
		margin-top: 12px;
	}
</style>
