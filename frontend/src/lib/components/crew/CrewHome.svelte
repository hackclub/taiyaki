<script lang="ts">
	import { day, hours, list, nameOf, type Crew, type CrewMe, type Member } from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewCountdown from './CrewCountdown.svelte';
	import CrewPhoto from './CrewPhoto.svelte';
	import Flame from './Flame.svelte';
	import HopText from './HopText.svelte';
	import JapanArt from './JapanArt.svelte';
	import thumbs from '#lib/assets/jam/doodle-thumbs.png?w=240;120&enhanced';
	import bear from '#lib/assets/jam/doodle-bear.png?w=234;117&enhanced';

	// Your crew: its name and the countdown to its date, then the crew as the
	// jam's equation: you + a friend + a friend = the discount (or Japan, once
	// everyone has a ticket). The shared flame and leaving are at the bottom.
	let {
		me,
		crew,
		busy,
		onrename,
		onremove,
		onleave,
		onbuy,
	}: {
		me: CrewMe;
		crew: Crew;
		busy: boolean;
		/** answers whether it worked */
		onrename: (name: string) => Promise<boolean>;
		onremove: (memberId: number) => void;
		onleave: () => void;
		onbuy: (e: MouseEvent) => void;
	} = $props();

	let renaming = $state(false);
	let newName = $state('');
	// an action waiting for a second click ("leave crew" → "yes, leave")
	let confirming = $state<string | null>(null);
	// which empty seat's link was just copied
	let copied = $state<number | null>(null);
	// shown when the browser won't let us copy
	let linkToCopy = $state<string | null>(null);

	const by = $derived(day(crew.tier.deadline));
	const madeIt = $derived(crew.status === 'made_it');
	const mine = $derived(crew.members.find((m) => m.isYou));
	const seats = $derived(crew.canInvite ? me.maxSize - crew.members.length : 0);
	const tooSmall = $derived(crew.members.length < me.minSize);
	// alone, with signup closed: nobody can join, so it can't make it
	const stuck = $derived(tooSmall && !crew.canInvite);
	const discount = $derived(`${crew.tier.discountHours}-hour discount`);

	const anyTicket = $derived(crew.members.some((m) => m.status === 'has_ticket'));
	const others = $derived(crew.members.filter((m) => !m.isYou && m.status !== 'has_ticket').map(nameOf));

	// who today's flame is waiting on; people with a ticket are done with it
	const flameToday = $derived.by(() => {
		if (crew.flame.litToday) return 'lit today!';
		const waiting = crew.members.filter((m) => !m.codedToday && m.status !== 'has_ticket');
		return waiting.length ? `today it's waiting on ${list(waiting.map((m) => (m.isYou ? 'you' : nameOf(m))))}` : '';
	});

	const STATUS: Record<Member['status'], string> = {
		in_progress: 'still coding',
		awaiting_review: 'in review',
		approved: 'ready to buy!',
		has_ticket: 'got their ticket!',
		missed: 'no ticket in time',
	};
	const statusOf = (m: Member) => (m.isYou && m.status === 'has_ticket' ? 'got your ticket!' : STATUS[m.status]);

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		if (await onrename(newName.trim())) renaming = false;
	}

	/** The first click asks, the second does it. */
	function sure(key: string, run: () => void) {
		if (confirming !== key) {
			confirming = key;
			return;
		}
		confirming = null;
		run();
	}

	async function copyInvite(seat: number) {
		const link = `${location.origin}/app?window=crew&code=${crew.inviteCode}`;
		try {
			await navigator.clipboard.writeText(link);
			copied = seat;
			setTimeout(() => (copied = null), 2500);
		} catch {
			linkToCopy = link;
		}
	}
</script>

<div data-mode={crew.tier.key}>
	<div class="hero">
		<div>
			<h1 aria-label="Crew"><HopText text="Crew" /></h1>
			{#if renaming}
				<form class="rename" onsubmit={rename}>
					<input
						bind:value={newName}
						maxlength={40}
						aria-label="Crew name"
						disabled={busy}
						{@attach (input) => input.select()}
					/>
					<button type="submit" class="cta cta--small" disabled={busy || !newName.trim()}>save</button>
					<button type="button" class="tk-plain link" onclick={() => (renaming = false)}>cancel</button>
				</form>
			{:else}
				<h2 class="crew-name" aria-label={crew.name}><HopText text={crew.name} /></h2>
				<button
					type="button"
					class="tk-plain link"
					onclick={() => {
						newName = crew.name;
						renaming = true;
					}}>rename</button
				>
			{/if}
		</div>
		{#if madeIt}
			<div class="japan"><JapanArt cheer /></div>
		{:else}
			<CrewCountdown until={crew.tier.deadline} label="tickets by {by}" />
		{/if}
	</div>

	{#if mine?.status === 'approved'}
		<div class="tk-card news">
			<enhanced:img src={thumbs} sizes="92px" alt="" />
			<p>
				<strong>you've got {me.targetHours} hours approved!</strong> you can buy your ticket, and your crew needs you to
				have it by {by}
			</p>
			<a class="tk-button cta" href="/app?window=shop-item&item={me.ticketItemId}" onclick={onbuy}>buy your ticket</a>
		</div>
	{:else if madeIt}
		<div class="tk-card news">
			<enhanced:img src={thumbs} sizes="92px" alt="" />
			<p><strong>you all got your tickets!</strong> an organizer gives each of you the {discount} by hand</p>
		</div>
	{:else if mine?.status === 'has_ticket' && others.length > 0}
		<div class="tk-card news">
			<enhanced:img src={bear} sizes="92px" alt="" />
			<p><strong>you've got your ticket!</strong> now cheer {list(others)} on, they have until {by}</p>
		</div>
	{/if}

	<ul class="members" style:--cards={crew.members.length + seats}>
		{#each crew.members as m (m.memberId)}
			<li>
				<div class="tk-card member">
					{#if m.status === 'has_ticket'}
						<svg class="ticket" viewBox="0 0 86 52" aria-hidden="true">
							<path
								d="M9 6 C32 4 56 4 77 6 L78 18 C70 19 70 32 78 33 L77 46 C54 48 31 48 9 46 L8 33 C16 32 16 19 8 18 Z"
							/>
							<path class="mark" d="M57 9 V44 M22 27 L30 35 L43 18" />
						</svg>
					{/if}
					<div class="who">
						<CrewPhoto name={nameOf(m)} src={m.avatarUrl} size="clamp(60px, 5.6vw, 76px)" />
						<div>
							<p class="name">{nameOf(m)} {#if m.isYou}<span class="you">(you)</span>{/if}</p>
							<p class="status {m.status}">{statusOf(m)}</p>
						</div>
					</div>
					<p class="hours"><strong>{hours(m.approvedHours)}</strong> / {me.targetHours} hours approved</p>
					<p class="small">{hours(m.shippedHours)} shipped, {hours(m.trackedHours)} tracked</p>
					{#if m.removable}
						<p class="small">
							hasn't coded in a week.
							<button
								type="button"
								class="tk-plain link"
								disabled={busy}
								onclick={() => sure(`remove-${m.memberId}`, () => onremove(m.memberId))}
								>{confirming === `remove-${m.memberId}` ? 'yes, remove them' : 'remove them?'}</button
							>
						</p>
					{:else if m.status !== 'has_ticket' && !tooSmall}
						<p class="small coded"><Flame lit={m.codedToday} /> {m.codedToday ? 'coded today' : 'not yet today'}</p>
					{/if}
				</div>
			</li>
		{/each}
		{#each { length: seats }, i (i)}
			<li>
				<button type="button" class="tk-plain seat" class:needed={tooSmall && i === 0} onclick={() => copyInvite(i)}>
					<span class="seat-head">{copied === i ? 'link copied!' : 'invite a friend'}</span>
					<span>{copied === i ? 'now send it to them' : 'copies your invite link'}</span>
				</button>
			</li>
		{/each}
	</ul>
	{#if linkToCopy}<p class="copy">copy this link to send it: <span>{linkToCopy}</span></p>{/if}

	<div class="below">
		<CrewBackdrop />
		<div class="result" class:stuck>
			{#if !stuck}<span class="sym" aria-hidden="true">=</span>{/if}
			<div>
				<p class="result-head">{madeIt ? 'see you in japan!' : stuck ? "it's just you now" : `${discount} each`}</p>
				<p>
					{#if madeIt}
						everyone in your crew is going
					{:else if stuck}
						signup has closed and a crew needs {me.minSize} people, so this one can't get the
						discount{me.tiers.some((t) => t.signupOpen) ? '. leave it to start or join another one' : ''}
					{:else if tooSmall}
						your crew needs at least {me.minSize} people by {day(crew.tier.signupClosesAt)}
					{:else}
						if you all have a ticket by {by}. everyone or no one!
					{/if}
				</p>
			</div>
		</div>

		<!-- it needs two people, and once everyone has a ticket nobody has to keep it lit -->
		{#if crew.status === 'active' && !tooSmall}
			<section class="fire" aria-label="Crew flame">
				<Flame lit={crew.flame.litToday} size="clamp(62px, 6vw, 80px)" face />
				<div>
					<p class="fire-head">{crew.flame.streak ? `${crew.flame.streak}-day crew flame` : 'your crew flame'}</p>
					<p>
						it burns on days {anyTicket ? 'everyone without a ticket codes' : 'you all code'}
						{me.flameMinutes} minutes. {flameToday}
					</p>
				</div>
			</section>
		{/if}
	</div>

	<!-- a crew that made it is settled: nobody can leave it -->
	{#if !madeIt}
		<p class="foot">
			{#if crew.groupDm && !tooSmall}<span>the Fih checks in on your Slack group DM every monday</span>{/if}
			<button type="button" class="tk-plain link" disabled={busy} onclick={() => sure('leave', onleave)}
				>{confirming === 'leave' ? 'yes, leave the crew' : 'leave crew'}</button
			>
			{#if confirming === 'leave'}
				<button type="button" class="tk-plain link" onclick={() => (confirming = null)}>stay</button>
			{/if}
		</p>
	{/if}
</div>

<style>
	p {
		margin: 0;
		line-height: 1.25;
	}

	.rename {
		flex-direction: row;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
		max-width: 520px;
		margin-top: 6px;
	}

	.rename input {
		flex: 1 1 240px;
	}

	/* the words around it need a little room */
	.japan {
		width: clamp(150px, 15vw, 206px);
		margin: 28px clamp(60px, 9vw, 130px) 26px auto;
	}

	/* ---- what you can do, or what just happened ---- */
	.news {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px clamp(16px, 2vw, 28px);
		margin-top: clamp(20px, 2.6vw, 34px);
		padding: 18px clamp(18px, 2.2vw, 30px) 16px;
	}

	.news enhanced\:img {
		display: block;
		flex: none;
		width: auto;
		height: clamp(64px, 6.6vw, 92px);
	}

	.news p {
		flex: 1 1 240px;
		font-size: clamp(19px, 1.7vw, 23px);
	}

	.news strong {
		display: block;
		font-size: 1.45em;
		font-weight: 400;
		line-height: 1.15;
		color: var(--mode-deep);
	}

	/* ---- the crew: a card each, added up ---- */
	.members {
		--gap: clamp(40px, 4.4vw, 60px);
		display: grid;
		grid-template-columns: repeat(var(--cards), minmax(0, 330px));
		justify-content: center;
		gap: var(--gap);
		margin: clamp(26px, 3vw, 40px) 0 0;
		padding: 0;
		list-style: none;
	}

	.members li {
		position: relative;
		display: grid;
	}

	/* the + between two cards, drawn like the jam's */
	.members li + li::before {
		content: '+' / '';
		position: absolute;
		top: 50%;
		right: 100%;
		width: var(--gap);
		font-size: clamp(36px, 4vw, 56px);
		line-height: 1;
		text-align: center;
		color: #fff;
		-webkit-text-stroke: 8px #c59960;
		paint-order: stroke fill;
		transform: translateY(-50%);
	}

	/* a drawn ticket stuck on the corner of whoever has theirs */
	.ticket {
		position: absolute;
		top: -20px;
		right: -14px;
		width: clamp(70px, 6.2vw, 88px);
		overflow: visible;
		transform: rotate(9deg);
	}

	.ticket path {
		fill: var(--mode);
		stroke: var(--mode-edge);
		stroke-width: 4;
		stroke-linejoin: round;
		stroke-linecap: round;
	}

	.ticket .mark {
		fill: none;
		stroke: var(--mode-on);
	}

	.member {
		margin: 0;
		padding: 20px 22px 16px;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 14px;
	}

	.who > div {
		min-width: 0;
	}

	.name {
		font-size: clamp(22px, 2vw, 27px);
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	.you {
		font-size: 0.8em;
	}

	.status {
		margin-top: 4px;
		font-size: clamp(18px, 1.5vw, 21px);
	}

	.approved,
	.has_ticket {
		color: var(--mode-deep);
	}

	.hours {
		margin-top: 14px;
		font-size: 20px;
	}

	.hours strong {
		font-size: clamp(42px, 4vw, 56px);
		font-weight: 400;
		line-height: 1;
	}

	.small {
		margin-top: 4px;
		font-size: 18px;
	}

	/* an empty seat: a dashed outline waiting for someone's card */
	.members .seat {
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 6px;
		min-height: 170px;
		padding: 16px;
		border: 5px dashed #c59960;
		border-radius: 2px;
		background: rgb(255 255 255 / 0.28);
		font: 19px / 1.2 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--ink);
		text-decoration: none;
		cursor: var(--cursor-hand);
		transition:
			transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1),
			background 160ms ease;
	}

	.members .seat:hover {
		background: #fff;
		transform: scale(1.03);
	}

	/* the one you can't do without */
	.members .needed {
		border-color: var(--mode-edge);
		background: var(--mode);
		color: var(--mode-on);
	}

	.members .needed:hover {
		background: var(--mode);
	}

	.seat-head {
		font-size: clamp(25px, 2.4vw, 32px);
		text-decoration: underline;
		text-decoration-thickness: 2px;
		text-underline-offset: 5px;
	}

	.copy {
		margin-top: 18px;
		text-align: center;
	}

	.copy span {
		overflow-wrap: anywhere;
		text-transform: none;
		user-select: all;
	}

	/* ---- what it adds up to ---- */
	.below {
		position: relative;
	}

	.result {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(14px, 1.8vw, 24px);
		margin-top: clamp(24px, 3vw, 38px);
	}

	.result p {
		font-size: clamp(19px, 1.8vw, 24px);
	}

	.result .result-head {
		font-size: clamp(27px, 3.6vw, 46px);
		line-height: 1.1;
		color: var(--mode-deep);
	}

	.stuck {
		max-width: 38em;
		margin-inline: auto;
		text-align: center;
	}

	.fire {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		margin-top: clamp(28px, 3.6vw, 46px);
	}

	.fire p {
		font-size: clamp(18px, 1.6vw, 21px);
	}

	.fire .fire-head {
		font-size: clamp(25px, 2.5vw, 32px);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 4px 28px;
		margin-top: clamp(28px, 3.6vw, 44px);
		font-size: 18px;
	}

	/* stacked, with the + between them */
	@media (max-width: 900px) {
		.members {
			--gap: 52px;
			grid-template-columns: minmax(0, 1fr);
		}

		.members li + li::before {
			top: auto;
			right: 0;
			bottom: 100%;
			left: 0;
			width: auto;
			line-height: var(--gap);
			transform: none;
		}

		.members .seat {
			min-height: 110px;
		}
	}

	@media (max-width: 760px) {
		.japan {
			margin: 28px auto 26px;
		}
	}

	/* a phone needs the room for the words and the button */
	@media (max-width: 560px) {
		.ticket {
			right: -8px;
		}

		.news enhanced\:img {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.members .seat {
			transition: none;
		}

		.members .seat:hover {
			transform: none;
		}
	}
</style>
