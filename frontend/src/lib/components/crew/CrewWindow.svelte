<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { crewStore, errorText, type CrewMe } from '#lib/store/crewCache.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import Flame from './Flame.svelte';

	type Tier = components['schemas']['CrewTierResponse'];
	type Member = components['schemas']['CrewMemberResponse'];
	type Invite = components['schemas']['CrewInviteResponse'];
	type TierKey = Tier['key'];

	// Everything about crews: starting or finding one, the invite link's
	// preview, and your crew's progress once you're in one. The rules live in
	// the backend (crew/crew-rules.ts); this only shows them.
	let { code = null }: { code?: string | null } = $props();

	const me = $derived($crewStore);
	const crew = $derived(me?.crew ?? null);

	let tierKey = $state<TierKey | null>(null);
	let agree = $state(false);
	let newName = $state('');
	let joinCode = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let note = $state<string | null>(null);
	// an action waiting for a second click ("leave" → "yes, leave")
	let confirming = $state<string | null>(null);
	let renaming = $state(false);
	let renameTo = $state('');

	let invite = $state<Invite | null>(null);
	let inviteError = $state<string | null>(null);
	// set by "start my own instead", so the invite stops showing
	let ignoreInvite = $state(false);
	const showInvite = $derived(!!code && !crew && !ignoreInvite);

	const openTiers = $derived(me?.tiers.filter((t) => t.signupOpen) ?? []);
	const chosenTier = $derived(me?.tiers.find((t) => t.key === tierKey && t.signupOpen) ?? openTiers[0] ?? null);
	const blocked = $derived(me?.you.blockedReason ?? null);
	const inviteLink = $derived(
		crew && typeof location !== 'undefined' ? `${location.origin}/app?window=crew&code=${crew.inviteCode}` : '',
	);

	onMount(() => {
		crewStore.load(true);
	});

	// the invite link's crew, before joining
	$effect(() => {
		if (!showInvite || !code) return;
		const wanted = code;
		inviteError = null;
		api.GET('/api/crew/invite/{code}', { params: { path: { code: wanted } } })
			.then(({ data, error: err }) => {
				if (wanted !== code) return;
				if (data) invite = data;
				else inviteError = errorText(err, "Couldn't find that crew.");
			})
			.catch(() => (inviteError = "Couldn't load that crew. Try again?"));
	});

	// Runs a crew action. Each returns your whole crew state, which replaces
	// what the tile and this window show.
	async function act(run: () => Promise<{ data?: CrewMe; error?: unknown }>, done?: string) {
		if (busy) return;
		busy = true;
		error = null;
		note = null;
		try {
			const { data, error: err } = await run();
			if (data) {
				crewStore.set(data);
				confirming = null;
				if (done) note = done;
			} else {
				error = errorText(err, 'Something went wrong. Try again?');
			}
		} catch {
			error = "Couldn't reach Taiyaki. Try again?";
		} finally {
			busy = false;
		}
	}

	function needsConsent(): boolean {
		if (agree) return false;
		error = 'Tick the box to share your hours with your crew first.';
		return true;
	}

	function start() {
		if (!chosenTier || needsConsent()) return;
		const body = { tier: chosenTier.key, agreeToShare: true, name: newName.trim() || undefined };
		act(() => api.POST('/api/crew', { body }), 'Crew started! Send your invite link to a friend.');
	}

	function findMe() {
		if (!chosenTier || needsConsent()) return;
		const body = { tier: chosenTier.key, agreeToShare: true };
		act(() => api.POST('/api/crew/queue', { body }));
	}

	function join(c: string) {
		const trimmed = c.trim();
		if (!trimmed) {
			error = 'Paste the code from your invite link.';
			return;
		}
		if (needsConsent()) return;
		act(() => api.POST('/api/crew/join', { body: { code: trimmed, agreeToShare: true } }), "You're in!");
	}

	function leaveQueue() {
		act(() => api.DELETE('/api/crew/queue'));
	}

	function leave() {
		if (confirming !== 'leave') {
			confirming = 'leave';
			return;
		}
		act(() => api.POST('/api/crew/leave'), 'You left the crew.');
	}

	function remove(m: Member) {
		const key = `remove-${m.memberId}`;
		if (confirming !== key) {
			confirming = key;
			return;
		}
		act(() =>
			api.POST('/api/crew/members/{memberId}/remove', { params: { path: { memberId: m.memberId } } }),
		);
	}

	function rename(e: SubmitEvent) {
		e.preventDefault();
		const name = renameTo.trim();
		if (!name) return;
		act(() => api.PATCH('/api/crew/name', { body: { name } })).then(() => {
			if (!error) renaming = false;
		});
	}

	async function copyInvite() {
		try {
			await navigator.clipboard.writeText(inviteLink);
			note = 'Invite link copied!';
		} catch {
			note = 'Copy the link above to send it.';
		}
	}

	// Crew dates are the end of a day in New York, so they're shown as that
	// day wherever you are.
	function day(iso: string) {
		return new Date(iso).toLocaleDateString(undefined, {
			timeZone: 'America/New_York',
			month: 'short',
			day: 'numeric',
		});
	}

	function weekday(ymd: string) {
		return new Date(`${ymd}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' });
	}

	function daysLeft(iso: string) {
		return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
	}

	function hours(n: number) {
		return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
	}

	function pct(n: number, of: number) {
		return `${Math.min(100, (n / of) * 100)}%`;
	}

	const STATUS_TEXT: Record<Member['status'], string> = {
		in_progress: 'on the way',
		awaiting_review: 'shipped! in review',
		approved: 'made it!',
		missed: "didn't make it",
	};

	const PAST_TEXT: Record<string, string> = {
		waiting: 'everyone shipped, hours in review',
		made_it: 'made it!',
		missed: "didn't make it",
	};
</script>

<h1>Crew</h1>

{#if !me}
	<p class="tk-muted">loading…</p>
{:else if crew}
	<!-- ===== in a crew ===== -->
	<section class="crew-head">
		{#if renaming}
			<form class="rename" onsubmit={rename}>
				<input bind:value={renameTo} maxlength={40} aria-label="Crew name" disabled={busy} />
				<button type="submit" class="tk-button--grass" disabled={busy || !renameTo.trim()}>save</button>
				<button type="button" class="tk-plain" onclick={() => (renaming = false)}>cancel</button>
			</form>
		{:else}
			<h2>
				{crew.name}
				<button
					type="button"
					class="tk-plain rename-link"
					onclick={() => {
						renameTo = crew.name;
						renaming = true;
					}}>rename</button
				>
			</h2>
		{/if}
		<p class="tier-line">
			<span class="tk-tag">{crew.tier.name}</span>
			{crew.tier.discountHours}h off each · ship by {day(crew.tier.deadline)}
			{#if crew.status === 'active'}· <b>{daysLeft(crew.tier.deadline)} days left</b>{/if}
		</p>
	</section>

	{#if code && code !== crew.inviteCode}
		<p class="tk-card notice">You're already in a crew. Leave it first to join a different one.</p>
	{/if}

	{#if crew.status === 'forming'}
		<p class="tk-card notice">
			A crew needs at least {me.minSize} people. Send your invite link to a friend before signup closes on
			{day(crew.tier.signupClosesAt)}.
		</p>
	{/if}

	<section class="flame-box" aria-label="Crew flame">
		<div class="flame-count">
			<Flame lit={crew.flame.litToday} size="44px" />
			<p>
				<strong>{crew.flame.streak}</strong>
				day crew flame
				<small class="tk-muted">lit on days everyone codes {me.flameMinutes}+ minutes</small>
			</p>
		</div>
		<ol class="week">
			{#each crew.flame.days as d (d.date)}
				<li class:lit={d.lit} title={d.date}>
					<span class="dot"></span>
					<small>{weekday(d.date)}</small>
				</li>
			{/each}
		</ol>
	</section>

	<ul class="members">
		{#each crew.members as m (m.memberId)}
			<li class="member tk-card">
				<div class="who">
					<Avatar src={m.avatarUrl} size="48px" alt="" />
					<div>
						<p class="name">
							{m.displayName ?? 'someone'}
							{#if m.isYou}<small class="you-tag">(you)</small>{/if}
						</p>
						<p class="small">
							{#if m.codedToday}<span class="coded">coded today</span> ·{/if}
							{m.daysCodedThisWeek}/7 days this week
						</p>
					</div>
					<span class="tk-tag" class:tk-tag--grass={m.status === 'approved' || m.status === 'awaiting_review'}
						>{STATUS_TEXT[m.status]}</span
					>
				</div>
				<div
					class="bar"
					role="progressbar"
					aria-label="{m.displayName ?? 'Member'}'s shipped hours"
					aria-valuemin={0}
					aria-valuemax={me.targetHours}
					aria-valuenow={m.shippedHours}
				>
					<span class="shipped" style:width={pct(m.shippedHours, me.targetHours)}></span>
					<span class="approved" style:width={pct(m.approvedHours, me.targetHours)}></span>
				</div>
				<p class="small">
					<b>{hours(m.shippedHours)}</b>/{me.targetHours}h shipped · {hours(m.approvedHours)}h approved ·
					{hours(m.trackedHours)}h tracked
				</p>
				{#if m.removable}
					<p class="small idle">
						No {me.flameMinutes}-minute day in a week.
						<button type="button" class="tk-plain" disabled={busy} onclick={() => remove(m)}>
							{confirming === `remove-${m.memberId}` ? 'yes, remove them' : 'remove from crew'}
						</button>
					</p>
				{/if}
			</li>
		{/each}
	</ul>

	{#if crew.canInvite}
		<section class="invite">
			<h3>Invite a crewmate</h3>
			<p class="small">Anyone with this link can join until the crew has {me.maxSize} people.</p>
			<div class="invite-row">
				<input readonly value={inviteLink} aria-label="Invite link" onfocus={(e) => e.currentTarget.select()} />
				<button type="button" class="tk-button--grass" onclick={copyInvite}>copy</button>
			</div>
		</section>
	{/if}

	{#if crew.groupDm}
		<p class="small">Your crew has a Slack group DM with the Fih, who posts check-ins there every Monday.</p>
	{/if}

	<div class="leave">
		<button type="button" class="tk-button--ghost" disabled={busy} onclick={leave}>
			{confirming === 'leave' ? 'yes, leave the crew' : 'leave crew'}
		</button>
		{#if confirming === 'leave'}
			<button type="button" class="tk-plain" onclick={() => (confirming = null)}>stay</button>
		{/if}
	</div>
{:else}
	<!-- ===== not in a crew ===== -->
	{#if showInvite}
		<section class="tk-card invite-preview">
			{#if invite}
				<h2>Join {invite.name}?</h2>
				<p>
					<span class="tk-tag">{invite.tier.name}</span>
					{invite.tier.discountHours}h off each if everyone ships {me.targetHours}h by {day(invite.tier.deadline)}
				</p>
				<ul class="faces">
					{#each invite.members as m, i (i)}
						<li><Avatar src={m.avatarUrl} size="36px" alt="" /> {m.displayName ?? 'someone'}</li>
					{/each}
				</ul>
				{#if invite.full}
					<p class="tk-error">That crew is full.</p>
				{:else if !invite.tier.signupOpen}
					<p class="tk-error">Signup for {invite.tier.name} has closed.</p>
				{:else if blocked}
					<p class="tk-error">{blocked}</p>
				{:else}
					<label class="consent">
						<input type="checkbox" bind:checked={agree} />
						I'll share my tracked, shipped and approved hours with this crew.
					</label>
					<button type="button" class="tk-button--grass" disabled={busy} onclick={() => code && join(code)}>
						join crew
					</button>
				{/if}
			{:else if inviteError}
				<p class="tk-error">{inviteError}</p>
			{:else}
				<p class="tk-muted">loading the crew…</p>
			{/if}
			<button type="button" class="tk-plain" onclick={() => (ignoreInvite = true)}>start my own instead</button>
		</section>
	{:else}
		<p class="intro">
			Team up with 1 or 2 friends. Each of you ships <b>{me.targetHours} hours</b> by your tier's date. If everyone
			makes it, you each get hours off your ticket once your hours are approved. The earlier the date, the bigger the
			discount.
		</p>
		<p class="small">
			Your crew gets a Slack group DM and a crew flame that stays lit on days you all code {me.flameMinutes}+
			minutes.
		</p>

		<p class="you small">
			you: <b>{hours(me.you.shippedHours)}</b>/{me.targetHours}h shipped · {hours(me.you.trackedHours)}h tracked
		</p>

		{#if me.queue}
			<section class="tk-card queue">
				<h3>Finding you a crew…</h3>
				<p>
					You're in the {me.queue.tier.name} queue. We match people with similar hours and timezones, usually
					within a day, and the Fih will message your new crew on Slack.
				</p>
				<button type="button" class="tk-button--ghost" disabled={busy} onclick={leaveQueue}>stop looking</button>
			</section>
		{:else if blocked}
			<p class="tk-card notice">{blocked}</p>
		{:else if openTiers.length === 0}
			<p class="tk-card notice">Signup for every crew date has closed.</p>
		{:else}
			<fieldset class="tiers">
				<legend>Pick a date</legend>
				{#each me.tiers as t (t.key)}
					<label class:closed={!t.signupOpen}>
						<input
							type="radio"
							name="tier"
							value={t.key}
							checked={chosenTier?.key === t.key}
							disabled={!t.signupOpen}
							onchange={() => (tierKey = t.key)}
						/>
						<span class="tier-text">
							<strong>{t.name}: ship by {day(t.deadline)}</strong>
							<span>
								{t.discountHours}h off for each of you ·
								{t.signupOpen ? `signup closes ${day(t.signupClosesAt)}` : 'signup closed'}
							</span>
						</span>
					</label>
				{/each}
			</fieldset>

			<label class="consent">
				<input type="checkbox" bind:checked={agree} />
				I'll share my tracked, shipped and approved hours with my crew.
			</label>

			<div class="ways">
				<section class="tk-card way">
					<h3>Start a crew</h3>
					<p class="small">Then send the invite link to 1 or 2 friends.</p>
					<input bind:value={newName} maxlength={40} placeholder="crew name (optional)" aria-label="Crew name" />
					<button type="button" class="tk-button--grass" disabled={busy} onclick={start}>start crew</button>
				</section>
				<section class="tk-card way">
					<h3>Find me a crew</h3>
					<p class="small">We'll match you with people at about your hours, in about your timezone.</p>
					<button type="button" disabled={busy} onclick={findMe}>match me</button>
				</section>
				<section class="tk-card way">
					<h3>Have a code?</h3>
					<p class="small">From a friend's invite link.</p>
					<input bind:value={joinCode} maxlength={16} placeholder="invite code" aria-label="Invite code" />
					<button type="button" disabled={busy} onclick={() => join(joinCode)}>join</button>
				</section>
			</div>
		{/if}
	{/if}
{/if}

{#if error}
	<p class="tk-error" role="alert">{error}</p>
{:else if note}
	<p class="status" role="status">{note}</p>
{/if}

{#if me && me.pastCrews.length > 0}
	<section class="past">
		<h3>Past crews</h3>
		<ul class="tk-list">
			{#each me.pastCrews as p (p.crewId)}
				<li>
					<span>{p.name} <small class="tk-muted">{p.tier.name}, {day(p.tier.deadline)}</small></span>
					<span>
						{PAST_TEXT[p.status] ?? p.status}
						{#if p.status === 'made_it'}
							<span class="tk-tag" class:tk-tag--grass={p.discountGiven}>
								{p.discountGiven ? `${p.tier.discountHours}h added` : `${p.tier.discountHours}h coming`}
							</span>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 14px;
		margin-bottom: 4px;
		overflow-wrap: anywhere;
	}

	.rename-link {
		font-size: 18px;
	}

	.rename {
		flex-direction: row !important;
		align-items: center;
		max-width: none !important;
	}

	.rename input {
		max-width: 360px;
		margin: 0 !important;
	}

	.rename button {
		margin: 0 0 0 10px;
	}

	.tier-line {
		margin-bottom: 18px;
	}

	.small,
	small {
		font-size: 16px;
	}

	.notice {
		margin: 0 0 22px 10px;
	}

	/* ---- the flame ---- */
	.flame-box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px 28px;
		margin: 0 0 24px;
	}

	.flame-count {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.flame-count p {
		margin: 0;
		line-height: 1.1;
	}

	.flame-count strong {
		font-size: 40px;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}

	.flame-count small {
		display: block;
	}

	.week {
		display: flex;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.week li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}

	.dot {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		border: 3px solid #d8c2a0;
		background: #fff8ec;
	}

	.week li.lit .dot {
		border-color: #d9531e;
		background: #ff8a3d;
	}

	/* ---- members ---- */
	.members {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: 24px 20px;
		margin: 0 0 28px;
		padding: 0;
		list-style: none;
	}

	.member {
		padding: 18px 18px 12px;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 10px;
	}

	.who > div {
		flex: 1;
		min-width: 0;
	}

	.who p {
		margin: 0;
	}

	.name {
		font-size: 21px;
		overflow-wrap: anywhere;
	}

	.you-tag {
		margin-left: 4px;
		color: var(--ink-soft);
	}

	.coded {
		color: var(--grass-deep);
	}

	.member p.small {
		margin: 6px 0 0;
	}

	.bar {
		position: relative;
		height: 14px;
		overflow: hidden;
		background: #f3e3c4;
		border-radius: 9px 7px 8px 10px / 8px 10px 7px 9px;
	}

	.bar span {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
	}

	.shipped {
		background: #e1b779;
	}

	.approved {
		background: linear-gradient(180deg, var(--grass) 0%, var(--grass-deep) 100%);
	}

	.idle button {
		font-size: 16px;
	}

	/* ---- invite ---- */
	.invite {
		margin: 0 0 20px;
	}

	.invite h3 {
		margin-bottom: 2px;
	}

	.invite-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.invite-row input {
		margin: 6px 0 !important;
		font-size: 18px !important;
	}

	.invite-row button {
		margin: 0 0 0 8px;
	}

	.leave {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 12px;
	}

	/* ---- not in a crew ---- */
	.intro {
		font-size: 20px;
		line-height: 1.3;
	}

	.you {
		margin-bottom: 20px;
	}

	.tiers {
		margin-bottom: 18px;
	}

	.tiers legend {
		margin-bottom: 6px;
	}

	.tiers label.closed {
		opacity: 0.55;
	}

	.tier-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.tier-text strong {
		font-size: 21px;
		color: var(--ink);
	}

	.tier-text span {
		font-size: 17px;
		color: var(--ink-soft);
	}

	.consent {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		margin: 0 0 22px 4px;
		font-weight: 400;
	}

	.ways {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr));
		gap: 24px 20px;
		margin-bottom: 18px;
	}

	.way {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 20px 18px 6px;
	}

	.way h3 {
		margin-bottom: 4px;
	}

	.way p {
		margin-bottom: 10px;
	}

	.way input {
		margin: 0 0 12px !important;
		font-size: 19px !important;
	}

	.way button {
		margin: auto 0 14px 6px;
	}

	.queue {
		margin-bottom: 22px;
	}

	.queue button {
		margin: 4px 0 0 6px;
	}

	.invite-preview {
		margin-bottom: 24px;
	}

	.invite-preview h2 {
		margin-bottom: 8px;
	}

	.faces {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 22px;
		margin: 6px 0 16px;
		padding: 0;
		list-style: none;
	}

	.faces li {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.invite-preview > button {
		display: block;
		margin: 6px 0 0 6px;
	}

	.invite-preview > .tk-plain {
		margin-top: 12px;
		font-size: 17px;
	}

	.status,
	.tk-error {
		margin: 8px 0 0;
		font-size: 17px;
	}

	.status {
		color: var(--grass-deep);
	}

	.past {
		margin-top: 32px;
	}
</style>
