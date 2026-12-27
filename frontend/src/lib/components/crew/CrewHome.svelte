<script lang="ts">
	import { tick } from 'svelte';
	import {
		anyModeOpen,
		canBuy,
		day,
		hours,
		isStuck,
		list,
		moment,
		nameOf,
		removalCosts,
		type Crew,
		type CrewMe,
		type Member,
	} from './crew.ts';
	import CrewBackdrop from './CrewBackdrop.svelte';
	import CrewCountdown from './CrewCountdown.svelte';
	import CrewPhoto from './CrewPhoto.svelte';
	import Flame from './Flame.svelte';
	import HopText from './HopText.svelte';
	import JapanArt from './JapanArt.svelte';
	import thumbs from '#lib/assets/jam/doodle-thumbs.png?w=240;120&enhanced';
	import bear from '#lib/assets/jam/doodle-bear.png?w=234;117&enhanced';

	// Your crew: its name and the countdown to its date, then the crew as the
	// jam's equation: you + a friend + a friend = the discount. The shared
	// flame and leaving are at the bottom.
	let {
		me,
		crew,
		busy,
		onrename,
		onremove,
		onleave,
		onbuy,
		onover,
		onlocked,
		onclear,
	}: {
		me: CrewMe;
		crew: Crew;
		busy: boolean;
		/** answers whether it worked */
		onrename: (name: string) => Promise<boolean>;
		onremove: (memberId: number) => void;
		onleave: () => void;
		onbuy: (e: MouseEvent) => void;
		/** the crew's date has just passed */
		onover: () => void;
		/** your first day in it has just ended, so you can't leave any more */
		onlocked: () => void;
		/** clears the last message */
		onclear: () => void;
	} = $props();

	let renaming = $state(false);
	let newName = $state('');
	let renameButton = $state<HTMLButtonElement>();
	// an action waiting for a second click ("leave crew" → "yes, leave"), and
	// when the first one was
	let confirming = $state<string | null>(null);
	let askedAt = 0;
	// which empty seat's link was just copied
	let copied = $state<number | null>(null);
	let copiedTimer: ReturnType<typeof setTimeout>;
	// shown when the browser won't let us copy
	let linkToCopy = $state<string | null>(null);

	const by = $derived(day(crew.tier.deadline));
	const madeIt = $derived(crew.status === 'made_it');
	const mine = $derived(crew.members.find((m) => m.isYou));
	const seats = $derived(crew.canInvite ? me.maxSize - crew.members.length : 0);
	const tooSmall = $derived(crew.members.length < me.minSize);
	// Alone, with signup closed: nobody can join, so it can't make it. Then the
	// one thing to do is start another (never buy a ticket first, since people
	// with a ticket can't be in a new crew).
	const stuck = $derived(isStuck(me, crew));
	const startAnother = $derived(stuck && anyModeOpen(me) && !me.you.hasTicket);
	const buyable = $derived(!stuck && canBuy(me, crew));
	const short = $derived(hours(me.targetHours - me.you.hoursToSpend));
	const discount = $derived(`${crew.tier.discountHours}-hour discount`);
	const fine = $derived(`${me.fineHours}-hour fine`);

	// You can only leave in your first day, or while you're on your own.
	const early = $derived(Date.parse(crew.leaveBy) > Date.now());
	const leaving = $derived.by(() => {
		if (stuck) return null;
		if (tooSmall) return `once a friend joins, you can${early ? ` only leave in your first ${me.leaveHours} hours` : "'t leave"}`;
		if (crew.canLeave) return `you can leave until ${moment(crew.leaveBy)}, then you're in this until ${by}`;
		return `you can only leave a crew in your first ${me.leaveHours} hours, so you're in this until ${by}`;
	});

	$effect(() => {
		const left = Date.parse(crew.leaveBy) - Date.now();
		if (left <= 0) return;
		const timer = setTimeout(onlocked, left + 1000);
		return () => clearTimeout(timer);
	});

	const anyTicket = $derived(crew.members.some((m) => m.status === 'has_ticket'));
	const others = $derived(crew.members.filter((m) => !m.isYou && m.status !== 'has_ticket').map(nameOf));

	// who today's flame is waiting on; people with a ticket are done with it
	const flameToday = $derived.by(() => {
		if (crew.flame.litToday) return 'lit today!';
		const waiting = crew.members.filter((m) => !m.codedToday && m.status !== 'has_ticket');
		// "today" is each person's own, so some may be a date ahead of the rest
		if (!waiting.length) return "you've all coded today, just not on the same date yet (time zones!)";
		return `today it's waiting on ${list(waiting.map((m) => (m.isYou ? 'you' : nameOf(m))))}`;
	});

	const STATUS: Record<Member['status'], string> = {
		in_progress: 'still coding',
		awaiting_review: 'in review',
		approved: 'hours approved!',
		has_ticket: 'got their ticket!',
		missed: 'no ticket in time',
	};
	function statusOf(m: Member) {
		if (m.isYou && m.status === 'has_ticket') return 'got your ticket!';
		if (m.isYou && buyable) return 'ready to buy!';
		return STATUS[m.status];
	}

	// Someone whose hours are done or in review isn't idle, just waiting.
	const canRemove = (m: Member) => m.removable && m.status !== 'approved' && m.status !== 'awaiting_review';

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		const form = e.currentTarget as HTMLFormElement;
		if (await onrename(newName.trim())) stopRenaming();
		else form.querySelector('input')?.focus();
	}

	async function stopRenaming() {
		renaming = false;
		await tick();
		renameButton?.focus();
	}

	function cancelRename() {
		onclear();
		stopRenaming();
	}

	/** Escape only leaves the renaming, not the whole window. */
	function escapes(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		cancelRename();
	}

	/**
	 * The first click asks, the second does it. The button that does it is in
	 * the same place, so a double-click (or holding Enter, see noRepeat) has
	 * to only count as the first.
	 */
	function sure(e: MouseEvent, key: string, run: () => void) {
		if (confirming !== key) {
			confirming = key;
			askedAt = e.timeStamp;
			return;
		}
		if (e.detail > 1 || e.timeStamp - askedAt < 400) return;
		confirming = null;
		run();
	}

	function noRepeat(e: KeyboardEvent) {
		if (e.repeat) e.preventDefault();
	}

	async function copyInvite(seat: number) {
		const link = `${location.origin}/app?window=crew&code=${crew.inviteCode}`;
		try {
			await navigator.clipboard.writeText(link);
			linkToCopy = null;
			copied = seat;
			clearTimeout(copiedTimer);
			copiedTimer = setTimeout(() => (copied = null), 2500);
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
						readonly={busy}
						onkeydown={escapes}
						{@attach (input) => input.select()}
					/>
					<button type="submit" class="cta cta--small" disabled={busy || !newName.trim()} onkeydown={escapes}
						>save</button
					>
					<button type="button" class="tk-plain link" onclick={cancelRename} onkeydown={escapes}>cancel</button>
				</form>
			{:else}
				<h2 class="crew-name" aria-label={crew.name}><HopText text={crew.name} /></h2>
				<button
					bind:this={renameButton}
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
		{:else if !stuck}
			<CrewCountdown until={crew.tier.deadline} label="tickets by {by}" {onover} />
		{/if}
	</div>

	{#if stuck}
		<!-- nothing to buy or wait for here, see below -->
	{:else if buyable}
		<div class="tk-card news">
			<enhanced:img src={thumbs} sizes="92px" alt="" />
			<p>
				<strong>you've got enough hours!</strong> buy your ticket, your crew needs you to have it by {by}
			</p>
			<a class="tk-button cta" href="/app?window=shop-item&item={me.ticketItemId}" onclick={onbuy}>buy your ticket</a>
		</div>
	{:else if mine?.status === 'approved'}
		<!-- enough hours approved, but some went on other things in the shop -->
		<div class="tk-card news">
			<enhanced:img src={bear} sizes="92px" alt="" />
			<p>
				<strong>you need {short} more {short === '1' ? 'hour' : 'hours'}</strong> you've spent some in the shop, and your
				crew needs you to have your ticket by {by}
			</p>
		</div>
	{:else if madeIt}
		<div class="tk-card news">
			<enhanced:img src={thumbs} sizes="92px" alt="" />
			<p><strong>you all got your tickets!</strong> everyone in your crew is going</p>
		</div>
	{:else if mine?.status === 'has_ticket' && others.length > 0}
		<div class="tk-card news">
			<enhanced:img src={bear} sizes="92px" alt="" />
			<p><strong>you've got your ticket!</strong> now cheer {list(others)} on, they have until {by}</p>
		</div>
	{/if}

	<ul class="members" class:alone={stuck} style:--cards={crew.members.length + seats}>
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
					<p class="small">{hours(m.shippedHours)} shipped</p>
					{#if canRemove(m)}
						{@const asked = confirming === `remove-${m.memberId}`}
						<p class="small">
							{#if !asked}
								hasn't coded in a week.
							{:else}
								they can't come back{removalCosts(crew) ? `, and they still get the ${fine}` : ''}.
							{/if}
							<button
								type="button"
								class="tk-plain link"
								disabled={busy}
								onkeydown={noRepeat}
								onclick={(e) => sure(e, `remove-${m.memberId}`, () => onremove(m.memberId))}
								>{asked ? 'yes, remove them' : 'remove them?'}</button
							>
						</p>
					{:else if m.status !== 'has_ticket' && !tooSmall}
						<p class="small coded"><Flame lit={m.codedToday} /> {m.codedToday ? 'coded today' : 'not yet today'}</p>
					{/if}
				</div>
			</li>
		{/each}
		{#each { length: seats }, i (i)}
			<!-- a crew only needs one more; the other seat is there if you want it -->
			{@const spare = tooSmall && i > 0}
			<li>
				<button
					type="button"
					class="tk-plain seat"
					class:needed={tooSmall && !spare}
					aria-label={spare ? 'room for one more, copies your invite link' : undefined}
					onclick={() => copyInvite(i)}
				>
					{#if copied === i}
						<span class="seat-head">link copied!</span>
						<span>now send it to them</span>
					{:else if spare}
						<span class="seat-head">room for one more</span>
					{:else}
						<span class="seat-head">invite a friend</span>
						<span>copies your invite link</span>
					{/if}
				</button>
			</li>
		{/each}
	</ul>
	<div role="status">
		{#if copied !== null}<span class="sr-only">link copied! now send it to them</span>{/if}
		{#if linkToCopy}<p class="copy">copy this link to send it: <span>{linkToCopy}</span></p>{/if}
	</div>

	<div class="below">
		<CrewBackdrop />
		<div class="result" class:stuck>
			{#if !stuck}<span class="sym" aria-hidden="true">=</span>{/if}
			<div>
				<p class="result-head">
					{#if !stuck}{discount} each{:else if me.you.hasTicket}you're going to Japan!{:else}it's just you now{/if}
				</p>
				<p>
					{#if madeIt}
						an organizer gives it to each of you by hand
					{:else if stuck && me.you.hasTicket}
						you've got your ticket. it's just you in this crew, so there's no discount, and no fine
					{:else if stuck}
						signup closed and a crew needs {me.minSize} people, so there's no discount, and no fine
					{:else if tooSmall}
						your crew needs at least {me.minSize} people by {day(crew.tier.signupClosesAt)}
					{:else}
						if you all have a ticket by {by}. if not, it's a {fine} each
					{/if}
				</p>
				{#if startAnother}
					<button type="button" class="cta" disabled={busy} onclick={onleave}>leave and start another</button>
				{/if}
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
	{#if !madeIt && !startAnother}
		<div class="foot">
			{#if crew.groupDm && !tooSmall}<p>the Fih checks in on your Slack group DM every monday</p>{/if}
			{#if crew.canLeave}
				<p class="leave">
					<button
						type="button"
						class="tk-plain link"
						disabled={busy}
						onkeydown={noRepeat}
						onclick={(e) => sure(e, 'leave', onleave)}
						>{confirming === 'leave' ? 'yes, leave the crew' : 'leave crew'}</button
					>
					{#if confirming === 'leave'}
						<button type="button" class="tk-plain link" onclick={() => (confirming = null)}>stay</button>
					{/if}
				</p>
			{/if}
			{#if leaving}<p class="line">{leaving}</p>{/if}
			<p class="line" role="status">
				{#if confirming === 'leave' && !crew.tier.signupOpen}
					<!-- it shows up at the very bottom, which can be out of sight -->
					<span class="no-return" {@attach (el) => el.scrollIntoView({ block: 'nearest' })}
						>signup has closed, so you can't come back</span
					>
				{/if}
			</p>
		</div>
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

	/* level with the input, whatever the theme does with a form's buttons */
	.rename button {
		align-self: center;
		margin-top: 0;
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
		/* the right side keeps its button clear of the window's x when scrolled */
		padding: 18px clamp(18px, 3.6vw, 52px) 16px clamp(18px, 2.2vw, 30px);
	}

	.news enhanced\:img {
		display: block;
		flex: none;
		width: auto;
		height: clamp(64px, 6.6vw, 92px);
	}

	.news p {
		flex: 1 1 240px;
		text-wrap: pretty;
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
		grid-template-columns: repeat(var(--cards), minmax(0, 340px));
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

	/* room for its shadow, so that starts level with the heading */
	.member {
		margin: 0 0 0 10px;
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
		text-wrap: balance;
	}

	.result .result-head {
		font-size: clamp(27px, 3.6vw, 46px);
		line-height: 1.1;
		color: var(--mode-deep);
	}

	.stuck {
		text-align: center;
	}

	/* Shorter than the rest, so the one button left shows without scrolling on
	   a small laptop, and narrow enough to stay off the doodles. */
	.result.stuck {
		margin-top: 22px;
	}

	.result.stuck .result-head {
		font-size: clamp(27px, 3vw, 40px);
	}

	.result.stuck p {
		max-width: 25em;
		margin-inline: auto;
	}

	.result.stuck .cta {
		margin-top: 14px;
	}

	@media (min-width: 761px) {
		.alone {
			margin-top: 0;
		}
	}

	/* no wider than leaves the doodles either side room */
	.fire {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		max-width: 640px;
		margin: clamp(28px, 3.6vw, 46px) auto 0;
	}

	.fire > div {
		min-width: 0;
	}

	.fire p {
		font-size: clamp(18px, 1.6vw, 21px);
		overflow-wrap: anywhere;
		text-wrap: pretty;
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
		text-align: center;
	}

	.leave {
		display: flex;
		gap: 28px;
	}

	/* on its own line under the buttons */
	.line {
		flex-basis: 100%;
		text-wrap: balance;
	}

	/* above where the window fades out */
	.no-return {
		display: block;
		scroll-margin-bottom: 40px;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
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
		/* a long name's first line stays clear of the window's x */
		.crew-name {
			margin-top: 10px;
		}

		.ticket {
			right: -8px;
		}

		/* "12.5 / 75 hours approved" on one line */
		.hours {
			font-size: 18px;
		}

		.result.stuck .cta {
			padding-inline: 0.8em;
			font-size: 23px;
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
