<script lang="ts">
	import { day, type CrewMe, type TierKey } from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewEquation from './CrewEquation.svelte';
	import CrewModeCard from './CrewModeCard.svelte';
	import CrewSteps from './CrewSteps.svelte';
	import HopText from './HopText.svelte';

	// The crew window before you're in a crew: what a crew is, pick a mode,
	// start one (or open an invite with its code), and how it works. Crews whose date has
	// passed show at the top, saying how they did.
	let {
		me,
		busy,
		onstart,
		oncode,
	}: { me: CrewMe; busy: boolean; onstart: (mode: TierKey) => void; oncode: (code: string) => void } = $props();

	let choice = $state<TierKey>('medium');
	const open = $derived(me.tiers.filter((t) => t.signupOpen));
	// the one you picked; if its signup is closed, the first that's open
	const picked = $derived(open.find((t) => t.key === choice) ?? open[0] ?? null);
	const blocked = $derived(me.you.blockedReason);

	let codeOpen = $state(false);
	let code = $state('');
</script>

<div class="hero">
	<div>
		<h1 aria-label="Crew"><HopText text="Crew" /></h1>
		<p class="lead">come to Japan with your crew</p>
		<p class="sub">code with friends, get discounts</p>
	</div>
	<CrewEquation />
</div>

{#each me.pastCrews as p (p.crewId)}
	{@const made = p.status === 'made_it'}
	<div class="tk-card past" data-mode={p.tier.key}>
		<p class="past-head">{p.name} {made ? 'made it!' : "didn't make it"}</p>
		<p>
			{#if made && p.discountGiven}
				an organizer has given each of you your {p.tier.discountHours}-hour discount
			{:else if made}
				an organizer gives each of you the {p.tier.discountHours}-hour discount by hand
			{:else if p.status === 'unformed'}
				nobody else joined before signup closed
			{:else}
				not everyone had a ticket by {day(p.tier.deadline)}{open.length && !blocked ? ', but you can start another one' : ''}
			{/if}
		</p>
	</div>
{/each}

{#if me.you.hasTicket}
	<!-- nothing left to win, so there's nothing to pick -->
	{#if blocked}<p class="big-note">{blocked}</p>{/if}
{:else}
	<fieldset class="pick">
		<legend>{picked ? 'pick a mode' : 'the modes'}</legend>
		<div class="modes">
			{#each me.tiers as t (t.key)}
				<CrewModeCard tier={t} picked={t.key === picked?.key} onpick={() => (choice = t.key)} />
			{/each}
		</div>
	</fieldset>

	<div class="go" data-mode={picked?.key}>
		<CrewBackdrop />
		{#if blocked}
			<p class="big-note">{blocked}</p>
		{:else if !picked}
			<p class="big-note">signup for every mode has closed</p>
		{:else}
			<button type="button" class="cta" disabled={busy} onclick={() => onstart(picked.key)}>start a crew</button>
			<p class="fine">
				<span>your crew sees your hours and if you have a ticket</span>
				<button type="button" class="tk-plain link" aria-expanded={codeOpen} onclick={() => (codeOpen = !codeOpen)}
					>have an invite code?</button
				>
			</p>
			{#if codeOpen}
				<form
					class="code"
					onsubmit={(e) => {
						e.preventDefault();
						oncode(code.trim());
					}}
				>
					<input
						bind:value={code}
						maxlength={16}
						placeholder="invite code"
						aria-label="Invite code"
						{@attach (input) => input.focus()}
					/>
					<button type="submit" class="cta cta--small" disabled={busy || !code.trim()}>open it</button>
				</form>
			{/if}
		{/if}
	</div>

	{#if picked}<CrewSteps {me} />{/if}
{/if}

<style>
	.lead {
		margin: 0;
		font-size: clamp(27px, 2.65vw, 38px);
		line-height: 1.12;
		text-wrap: balance;
	}

	.sub {
		margin: 6px 0 0;
		font-size: clamp(20px, 1.9vw, 26px);
		line-height: 1.2;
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

	.fine {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 4px 28px;
		margin: 14px 0 0;
		font-size: clamp(17px, 1.5vw, 20px);
		line-height: 1.3;
	}

	.code {
		flex-direction: row;
		align-items: center;
		gap: 14px;
		width: min(400px, 100%);
		margin-top: 14px;
	}

	.big-note {
		max-width: 36em;
		margin: 0;
		font-size: clamp(22px, 2.3vw, 30px);
		line-height: 1.25;
	}

	.past {
		margin-top: 26px;
		padding: 18px 24px 14px;
	}

	.past p {
		margin: 0;
		font-size: clamp(18px, 1.7vw, 22px);
		line-height: 1.3;
	}

	.past .past-head {
		font-size: clamp(25px, 2.7vw, 34px);
		line-height: 1.15;
		color: var(--mode-deep);
		overflow-wrap: anywhere;
	}

	.hero ~ .big-note {
		margin-top: 30px;
	}

	@media (max-width: 900px) {
		.modes {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
