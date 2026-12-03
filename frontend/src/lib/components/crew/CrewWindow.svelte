<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { crewStore, errorText, type CrewMe } from '#lib/store/crewCache.ts';
	import Avatar from '#lib/components/Avatar.svelte';
	import CrewArt from './CrewArt.svelte';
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
	let joinCode = $state('');
	// "have an invite code?" opens the code box
	let codeOpen = $state(false);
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
	const maxOff = $derived(Math.max(0, ...openTiers.map((t) => t.discountHours)));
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

	// Starting, queueing and joining all sit right under the line saying your
	// crew sees your name, avatar and hours, so pressing one is the agreement.
	function start() {
		if (!chosenTier) return;
		const body = { tier: chosenTier.key, agreeToShare: true };
		act(() => api.POST('/api/crew', { body }), 'Crew started! Send your invite link to a friend.');
	}

	function findMe() {
		if (!chosenTier) return;
		const body = { tier: chosenTier.key, agreeToShare: true };
		act(() => api.POST('/api/crew/queue', { body }));
	}

	function join(c: string) {
		const trimmed = c.trim();
		if (!trimmed) {
			error = 'Paste the code from your invite link.';
			return;
		}
		act(() => api.POST('/api/crew/join', { body: { code: trimmed, agreeToShare: true } }), "You're in!");
	}

	// Roughly how much a day you'd code from now to reach the target by a
	// tier's date, from the hours you've tracked so far.
	function perDay(t: Tier) {
		const left = Math.max(0, me ? me.targetHours - me.you.trackedHours : 0);
		if (left === 0) return "you've got the hours";
		const days = Math.max(1, daysLeft(t.deadline));
		return `~${hours(Math.ceil((left / days) * 10) / 10)}h a day`;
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
	<!-- Bold blue panels, a readable serif for everything but the big
	     headlines, and one big yellow button to press. -->
	<div class="start">
		{#if showInvite}
			<section class="tk-card panel invite-preview">
				{#if invite}
					<p class="kicker">you're invited</p>
					<h2 class="big">join {invite.name}</h2>
					<ul class="faces">
						{#each invite.members as m, i (i)}
							<li><Avatar src={m.avatarUrl} size="40px" alt="" /> {m.displayName ?? 'someone'}</li>
						{/each}
					</ul>
					<p class="lede">
						Everyone ships {me.targetHours}h by {day(invite.tier.deadline)}, everyone gets
						<mark>{invite.tier.discountHours}h off</mark> their ticket.
					</p>
					{#if invite.full}
						<p class="bad">That crew is full.</p>
					{:else if !invite.tier.signupOpen}
						<p class="bad">Signup for {invite.tier.name} has closed.</p>
					{:else if blocked}
						<p class="bad">{blocked}</p>
					{:else}
						<button type="button" class="cta" disabled={busy} onclick={() => code && join(code)}>join crew</button>
						<p class="fine">Your crew sees your name, avatar and hours.</p>
					{/if}
				{:else if inviteError}
					<p class="bad">{inviteError}</p>
				{:else}
					<p class="lede">loading the crew…</p>
				{/if}
				<button type="button" class="tk-plain link" onclick={() => (ignoreInvite = true)}>start my own instead</button>
			</section>
		{:else if me.queue}
			<section class="tk-card panel queue">
				<div class="panel-art"><CrewArt filled={1} /></div>
				<div class="panel-text">
					<p class="kicker">{me.queue.tier.name} · ship by {day(me.queue.tier.deadline)}</p>
					<h2 class="big">finding your crew…</h2>
					<p class="lede">
						We match people at your pace and timezone, usually within a day. The Fih will message your crew on
						Slack.
					</p>
					<button type="button" class="cta cta--ghost" disabled={busy} onclick={leaveQueue}>stop looking</button>
				</div>
			</section>
		{:else if blocked || openTiers.length === 0}
			<p class="tk-card notice">{blocked ?? 'Signup for every crew date has closed.'}</p>
		{:else}
			<section class="tk-card panel pitch">
				<div class="panel-text">
					<h2 class="big">ship {me.targetHours} hours with friends</h2>
					<p class="lede">Everyone makes it, everyone gets up to <mark>{maxOff}h off</mark> their ticket.</p>
					<ul class="perks">
						<li>2–3 people</li>
						<li><Flame lit size="20px" /> a shared flame</li>
						<li>a Slack group DM</li>
					</ul>
				</div>
				<div class="panel-art"><CrewArt filled={3} /></div>
			</section>

			<fieldset class="pick">
				<legend>pick your date</legend>
				<div class="tier-grid">
					{#each me.tiers as t (t.key)}
						<label class="tier" class:on={chosenTier?.key === t.key} class:closed={!t.signupOpen}>
							<input
								type="radio"
								name="crew-tier"
								value={t.key}
								checked={chosenTier?.key === t.key}
								disabled={!t.signupOpen}
								onchange={() => (tierKey = t.key)}
							/>
							<span class="off"><b>{t.discountHours}h</b> off</span>
							<span class="by">ship by {day(t.deadline)}</span>
							<span class="meta">
								{#if t.signupOpen}
									<span>{perDay(t)} ·</span>
									<span>join by {day(t.signupClosesAt)}</span>
								{:else}
									signup closed
								{/if}
							</span>
						</label>
					{/each}
				</div>
			</fieldset>

			<div class="actions">
				<button type="button" class="cta" disabled={busy} onclick={start}>start a crew</button>
				<button type="button" class="cta cta--ghost" disabled={busy} onclick={findMe}>find me a crew</button>
			</div>
			<p class="fine">
				Your crew sees your name, avatar and hours.
				<button type="button" class="tk-plain link" aria-expanded={codeOpen} onclick={() => (codeOpen = !codeOpen)}>
					have an invite code?
				</button>
			</p>
			{#if codeOpen}
				<form
					class="code-row"
					onsubmit={(e) => {
						e.preventDefault();
						join(joinCode);
					}}
				>
					<input bind:value={joinCode} maxlength={16} placeholder="invite code" aria-label="Invite code" />
					<button type="submit" class="cta cta--small" disabled={busy}>join</button>
				</form>
			{/if}
		{/if}
	</div>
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

	/* ---- not in a crew ----
	   The window turns the theme's blues tan, which left this page pale. It
	   brings its own colours back: a deep blue panel with white text, a
	   yellow button, and dark brown text on the cream. Everything but the
	   big headlines is in Judson, which reads far better than the drawn font
	   at body sizes. */
	.start {
		--deep: #0b55c4;
		--deep-2: #1a78ea;
		--deep-shadow: #073a8a;
		--sun: #ffd23f;
		--sun-shadow: #d99a00;
		--dark: #3d2a12;
		font-family: var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	.panel {
		--box-fill: linear-gradient(135deg, var(--deep-2) 0%, var(--deep) 100%);
		--box-shadow: -9px 7px 0 var(--deep-shadow);
		display: flex;
		align-items: center;
		gap: 20px 28px;
		margin: 0 0 30px 10px;
		padding: 28px clamp(20px, 3.5vw, 36px) 26px;
		color: #fff;
	}

	.panel-text {
		flex: 1;
		min-width: 0;
	}

	.panel-art {
		flex: none;
		width: clamp(110px, 18vw, 168px);
		aspect-ratio: 1;
		overflow: hidden;
		border: 5px solid #fff;
		border-radius: 22px 18px 20px 24px / 20px 24px 18px 22px;
		transform: rotate(3deg);
		box-shadow: -6px 5px 0 var(--deep-shadow);
	}

	.big {
		margin: 0 0 10px;
		font: 700 clamp(36px, 5vw, 52px) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow: -3px 3px 0 var(--deep-shadow);
		overflow-wrap: anywhere;
	}

	.kicker {
		margin: 0 0 6px;
		font-size: 18px;
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--sun);
	}

	.lede {
		margin: 0 0 14px;
		font-size: 22px;
		line-height: 1.3;
		color: #fff;
	}

	mark {
		background: none;
		color: var(--sun);
		font-weight: 700;
		white-space: nowrap;
	}

	.perks {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.perks li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 14px 4px;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.18);
		font-size: 17px;
		font-weight: 700;
	}

	/* the three dates, as big cards to pick from */
	.pick {
		margin: 0 0 26px;
	}

	.pick legend {
		margin: 0 0 12px 4px;
		font: 700 26px/1.1 var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	.tier-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
		gap: 18px 16px;
		padding-left: 8px;
	}

	.tier {
		--box-fill: #fff;
		--box-shadow: -6px 5px 0 #d9b57c;
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 16px 18px 14px;
		color: var(--dark);
		font-weight: 400;
		filter: drop-shadow(var(--box-shadow));
		transition: transform 120ms ease;
	}

	.tier::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: var(--box-fill);
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		transform: rotate(-0.3deg);
	}

	.tier:hover:not(.closed) {
		transform: translateY(-2px);
	}

	.tier.on {
		--box-fill: linear-gradient(135deg, var(--deep-2) 0%, var(--deep) 100%);
		--box-shadow: -6px 5px 0 var(--deep-shadow);
		color: #fff;
	}

	.tier.closed {
		opacity: 0.5;
	}

	/* the real radio stays for keyboards and screen readers; the card shows it */
	.tier input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.tier:has(input:focus-visible) {
		outline: 3px solid var(--dark);
		outline-offset: 4px;
	}

	.off {
		font-size: 20px;
		font-weight: 700;
	}

	.off b {
		font: 700 44px/1 var(--font-judson), Georgia, serif;
		color: var(--deep);
	}

	.tier.on .off b {
		color: var(--sun);
	}

	.by {
		font-size: 21px;
		font-weight: 700;
	}

	.meta {
		font-size: 16px;
		opacity: 0.8;
	}

	/* a narrow card breaks the line at the dot, not inside a date */
	.meta span {
		white-space: nowrap;
	}

	/* the big yellow button, and its white partner */
	.cta {
		--box-fill: var(--sun);
		--box-shadow: -6px 5px 0 var(--sun-shadow);
		padding: 15px 34px 12px;
		font: 700 26px/1.1 var(--font-judson), Georgia, serif;
		color: var(--dark);
		margin: 0 14px 12px 8px;
	}

	.cta--ghost {
		--box-fill: #fff;
		--box-shadow: -6px 5px 0 var(--deep-shadow);
		color: var(--deep);
	}

	.cta--small {
		padding: 10px 24px 8px;
		font-size: 21px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 6px;
	}

	.fine {
		margin: 4px 0 0 8px;
		font-size: 17px;
		color: var(--dark);
	}

	.panel .fine {
		color: #fff;
		opacity: 0.9;
	}

	/* .start outranks the theme's .tk .tk-plain */
	.start .link {
		margin-left: 6px;
		font: 700 17px var(--font-judson), Georgia, serif;
		color: var(--deep);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.start .panel .link {
		color: #fff;
	}

	.code-row {
		display: flex;
		flex-direction: row;
		align-items: center;
		gap: 4px;
		max-width: 420px;
		margin: 14px 0 0 8px;
	}

	.code-row input {
		margin: 0 !important;
		font: 700 20px var(--font-judson), Georgia, serif !important;
		background: #fff !important;
		color: var(--dark) !important;
	}

	.code-row .cta {
		margin: 0 0 0 12px;
	}

	.bad {
		margin: 0 0 12px;
		font-size: 20px;
		font-weight: 700;
		color: #ffd0cc;
	}

	.notice {
		font-size: 20px;
	}

	.invite-preview {
		display: block;
	}

	.invite-preview .cta {
		margin: 4px 0 8px 6px;
	}

	.invite-preview .link {
		display: block;
		margin: 14px 0 0;
	}

	.faces {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 22px;
		margin: 6px 0 16px;
		padding: 0;
		list-style: none;
		font-size: 20px;
		font-weight: 700;
	}

	.faces li {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.queue .cta {
		margin: 4px 0 0 6px;
	}

	/* On a phone the page has to get to the buttons fast: no picture in the
	   pitch, smaller type, and each date as a short row. */
	@media (max-width: 560px) {
		.panel {
			margin-bottom: 24px;
			padding: 22px 18px 20px;
		}

		.pitch .panel-art {
			display: none;
		}

		.queue {
			flex-direction: column;
			align-items: flex-start;
		}

		.queue .panel-art {
			width: 88px;
		}

		.big {
			font-size: 34px;
		}

		.lede {
			font-size: 19px;
		}

		.perks {
			gap: 6px;
		}

		.perks li {
			padding: 3px 11px 2px;
			font-size: 15px;
		}

		.pick legend {
			font-size: 23px;
		}

		.tier-grid {
			gap: 14px;
		}

		.tier {
			display: grid;
			grid-template-columns: auto 1fr;
			align-items: center;
			column-gap: 16px;
			padding: 10px 16px 8px;
		}

		.off {
			grid-row: span 2;
		}

		.off b {
			font-size: 38px;
		}

		.by {
			font-size: 19px;
		}

		.meta {
			font-size: 15px;
		}

		.cta {
			width: calc(100% - 14px);
			margin-right: 0;
		}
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
