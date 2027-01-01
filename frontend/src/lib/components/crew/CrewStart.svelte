<script lang="ts">
	import type { Snippet } from 'svelte';
	import {
		IN_REVIEW,
		canBuy,
		codeFrom,
		day,
		hasWon,
		inReview,
		moreHours,
		needsHackatime,
		type CrewMe,
		type TierKey,
	} from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewEquation from './CrewEquation.svelte';
	import CrewModeCard from './CrewModeCard.svelte';
	import CrewSteps from './CrewSteps.svelte';
	import HopText from './HopText.svelte';
	import JapanArt from './JapanArt.svelte';

	// The crew window before you're in a crew: what a crew is, pick a mode,
	// start one (or open an invite with its code), and how it works. Crews whose
	// date has passed show at the top, saying how they did. Someone who has
	// their ticket, or whose crew made it, has nothing left to win, so they get
	// a "you're going" or "buy your ticket" page instead. While a crew's hours
	// are in review they can only wait.
	let {
		me,
		busy,
		hackatime,
		onstart,
		oncode,
		onbuy,
		onclear,
	}: {
		me: CrewMe;
		busy: boolean;
		/** the button for linking Hackatime, in place of "start a crew" */
		hackatime: Snippet;
		onstart: (mode: TierKey) => void;
		oncode: (code: string) => void;
		onbuy: (e: MouseEvent) => void;
		/** clears the last message */
		onclear: () => void;
	} = $props();

	let choice = $state<TierKey>('medium');
	const open = $derived(me.tiers.filter((t) => t.signupOpen));
	// the one you picked; if its signup is closed, the first that's open
	const picked = $derived(open.find((t) => t.key === choice) ?? open[0] ?? null);
	const blocked = $derived(me.you.blockedReason);
	const going = $derived(me.you.hasTicket);
	const won = $derived(hasWon(me));
	const waiting = $derived(!won && inReview(me));
	// nothing left to win from another crew, or not yet
	const settled = $derived(going || won || waiting);
	const discountGiven = $derived(me.pastCrews.some((p) => p.discountGiven));
	const another = $derived(open.length && !blocked ? '. you can start another one' : '');

	function pick(key: TierKey) {
		choice = key;
		onclear();
	}

	let codeOpen = $state(false);
	let code = $state('');
</script>

<div class="hero">
	<div class="words">
		<h1 aria-label="Crew"><HopText text="Crew" /></h1>
		{#if going}
			<p class="lead">you're going to Japan!</p>
			<p class="sub">
				{won || waiting ? 'see you in Osaka' : "you already have your ticket, so you don't need a crew"}
			</p>
		{:else if won}
			<p class="lead">your crew made it!</p>
			{#if canBuy(me)}
				<p class="sub">now go get your ticket to Japan</p>
				<a class="tk-button cta buy" href="/app?window=shop-item&item={me.ticketItemId}" onclick={onbuy}
					>buy your ticket</a
				>
			{:else if discountGiven}
				<p class="sub">you need {moreHours(me)} to buy your ticket</p>
			{:else}
				<p class="sub">once you have your discount, you can buy your ticket</p>
			{/if}
		{:else if waiting}
			<p class="lead">{IN_REVIEW}</p>
		{:else}
			<p class="lead offer">get a discount on the ticket to Japan</p>
			<p class="sub">code with 1 or 2 friends</p>
		{/if}
	</div>
	{#if going && !won}
		<div class="japan"><JapanArt cheer /></div>
	{:else}
		<div class:pitch={!settled}><CrewEquation /></div>
	{/if}
</div>

{#each me.pastCrews as p (p.crewId)}
	{@const made = p.status === 'made_it'}
	{@const reviewing = p.status === 'in_review'}
	<div class="tk-card past" data-mode={p.tier.key}>
		<p class="past-head">
			{p.name}
			{#if made}made it!{:else if reviewing}is in review{:else if p.status === 'unformed'}didn't get going{:else}didn't
				make it{/if}
		</p>
		<p>
			{#if made && p.discountGiven}
				an organizer has given you your {p.tier.discountHours}-hour discount
			{:else if made}
				an organizer gives each of you the {p.tier.discountHours}-hour discount by hand
			{:else if reviewing}
				you all shipped {p.tier.targetHours} hours by {day(p.tier.deadline)}, so you each get the
				{p.tier.discountHours}-hour discount once they're approved
			{:else if p.status === 'unformed'}
				nobody else joined before signup closed, so there's no fine{another}
			{:else if p.fineTaken}
				not everyone got to {p.tier.targetHours} hours by {day(p.tier.deadline)}. an organizer has taken your
				{me.fineHours}-hour fine{another}
			{:else if p.fined}
				not everyone got to {p.tier.targetHours} hours by {day(p.tier.deadline)}, so an organizer takes a
				{me.fineHours}-hour fine from each of you by hand{another}
			{:else}
				it was just you left by {day(p.tier.deadline)}, so there's no discount, and no fine{another}
			{/if}
		</p>
	</div>
{/each}

{#if !settled}
	<fieldset class="pick">
		<legend>{picked ? 'pick a mode' : 'the modes'}</legend>
		<div class="modes">
			{#each me.tiers as t (t.key)}
				<CrewModeCard tier={t} picked={t.key === picked?.key} onpick={() => pick(t.key)} />
			{/each}
		</div>
	</fieldset>

	<div class="go" data-mode={picked?.key}>
		<CrewBackdrop />
		{#if !picked}
			<p class="big-note">signup for every mode has closed</p>
		{:else if needsHackatime(me)}
			{@render hackatime()}
		{:else if blocked}
			<p class="big-note">{blocked}</p>
		{:else}
			<button type="button" class="cta" disabled={busy} onclick={() => onstart(picked.key)}>start a crew</button>
			<p class="fine">
				if you don't all ship {picked.targetHours} hours by {day(picked.deadline)}, you each get a
				{me.fineHours}-hour fine
				<span>you can only leave in your first {me.leaveHours} hours. your crew can see your hours</span>
			</p>
			<button type="button" class="tk-plain link" aria-expanded={codeOpen} onclick={() => (codeOpen = !codeOpen)}
				>have an invite code?</button
			>
			{#if codeOpen}
				<form
					class="code"
					onsubmit={(e) => {
						e.preventDefault();
						oncode(codeFrom(code));
					}}
				>
					<!-- long enough for a whole invite link -->
					<input
						bind:value={code}
						maxlength={300}
						placeholder="invite code"
						aria-label="Invite code"
						{@attach (input) => input.focus()}
					/>
					<button type="submit" class="cta cta--small" disabled={busy || !codeFrom(code)}>open it</button>
				</form>
			{/if}
		{/if}
	</div>

	{#if picked}<CrewSteps {me} tier={picked} />{/if}
{/if}

<style>
	.lead {
		margin: 0;
		font-size: clamp(27px, 2.65vw, 38px);
		line-height: 1.12;
		text-wrap: balance;
	}

	.words {
		container-type: inline-size;
	}

	/* Always on one line, as big as its column has room for: its words are just
	   under 16 times as wide as their font size. */
	.offer {
		font-size: min(38px, 100cqi / 16.1);
		white-space: nowrap;
	}

	.offer + .sub {
		font-size: min(26px, 100cqi / 18);
	}

	/* clear of the window's x, which stays put while the window narrows */
	.pitch {
		margin-right: clamp(20px, 96px - 5.3vw, 38px);
	}

	.sub {
		margin: 6px 0 0;
		font-size: clamp(20px, 1.9vw, 26px);
		line-height: 1.2;
	}

	/* long enough to win over .cta's margin in CrewWindow */
	.hero .words .buy {
		margin-top: 18px;
	}

	/* room above the cards for the cat */
	.pick {
		margin-top: clamp(22px, 2.6vw, 36px);
	}

	.pick legend {
		margin: 0 0 clamp(14px, 1.5vw, 20px);
		font-size: clamp(24px, 2.4vw, 32px);
		font-weight: 400;
		line-height: 1.1;
		color: var(--ink);
	}

	.modes {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: clamp(20px, 2.4vw, 34px);
	}

	.go {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: clamp(24px, 2.6vw, 36px);
		text-align: center;
	}

	.fine span {
		display: block;
	}

	.go .link {
		margin-top: 4px;
		font-size: clamp(17px, 1.5vw, 20px);
	}

	.code {
		flex-direction: row;
		align-items: center;
		gap: 14px;
		width: min(400px, 100%);
		margin-top: 14px;
	}

	/* level with the input, whatever the theme does with a form's button */
	.code button {
		align-self: center;
		margin-top: 0;
	}

	.big-note {
		max-width: 36em;
		margin: 0;
		font-size: clamp(22px, 2.3vw, 30px);
		line-height: 1.25;
		text-wrap: balance;
	}

	.past {
		margin-top: 26px;
		padding: 18px 24px 14px;
	}

	.past p {
		margin: 0;
		font-size: clamp(18px, 1.7vw, 22px);
		line-height: 1.3;
		text-wrap: pretty;
	}

	.past .past-head {
		font-size: clamp(25px, 2.7vw, 34px);
		line-height: 1.15;
		color: var(--mode-deep);
		overflow-wrap: anywhere;
		text-wrap: balance;
	}

	/* a small laptop still shows the whole button under a past crew */
	@media (min-width: 901px) and (max-height: 860px) {
		.past {
			margin-top: 12px;
			padding-block: 12px 9px;
		}

		.past .past-head {
			font-size: 28px;
		}

		.past ~ .go {
			margin-top: 16px;
		}
	}

	/* its words pop up above and below it, clear of the window's x */
	.japan {
		width: clamp(150px, 15vw, 206px);
		margin: 28px clamp(76px, 9vw, 130px) 26px auto;
	}

	/* beside the drawing, the headline would get too small to read */
	@media (max-width: 1100px) {
		.pitch {
			display: none;
		}
	}

	@media (max-width: 900px) {
		.modes {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 760px) {
		.japan {
			margin: 28px auto 26px;
		}
	}

	/* a phone fits all three modes and the button on one screen */
	@media (max-width: 560px) {
		.offer + .sub {
			margin-top: 2px;
			font-size: 17px;
		}

		.pick {
			margin-top: 18px;
		}

		.pick legend {
			margin-bottom: 10px;
		}

		.modes {
			gap: 14px;
		}

		.go {
			margin-top: 18px;
		}
	}
</style>
