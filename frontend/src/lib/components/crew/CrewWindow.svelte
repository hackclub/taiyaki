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

	// Everything about crews: starting one, the invite link's preview, and
	// your crew's progress once you're in one. The rules live in the backend
	// (crew/crew-rules.ts); this only shows them.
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

	// Starting and joining sit right under the line saying your crew sees
	// your name, avatar and hours, so pressing one is the agreement.
	function start() {
		if (!chosenTier) return;
		const body = { tier: chosenTier.key, agreeToShare: true };
		act(() => api.POST('/api/crew', { body }), 'Crew started! Send your invite link to a friend.');
	}

	function join(c: string) {
		const trimmed = c.trim();
		if (!trimmed) {
			error = 'Paste the code from your invite link.';
			return;
		}
		act(() => api.POST('/api/crew/join', { body: { code: trimmed, agreeToShare: true } }), "You're in!");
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

	const discount = (t: Tier) => `${t.discountHours}-hour discount`;

	const STATUS_TEXT: Record<Member['status'], string> = {
		in_progress: 'on the way',
		awaiting_review: 'in review',
		approved: 'made it!',
		missed: "didn't make it",
	};

	const PAST_TEXT: Record<string, string> = {
		waiting: 'everyone qualified, hours in review',
		made_it: 'made it!',
		missed: "didn't make it",
	};
</script>

<h1>Crew</h1>

<!-- The whole window uses its own colours (a dark grass green, dark brown
     text on the cream) and Judson for everything but the big headlines,
     which reads far better than the drawn font at body sizes. -->
<div class="crew-ui">
	{#if !me}
		<p class="muted">loading…</p>
	{:else if crew}
		<!-- ===== in a crew ===== -->
		<section class="crew-head">
			{#if renaming}
				<form class="rename" onsubmit={rename}>
					<input bind:value={renameTo} maxlength={40} aria-label="Crew name" disabled={busy} />
					<button type="submit" class="cta cta--small" disabled={busy || !renameTo.trim()}>save</button>
					<button type="button" class="tk-plain link" onclick={() => (renaming = false)}>cancel</button>
				</form>
			{:else}
				<h2 class="crew-name">
					{crew.name}
					<button
						type="button"
						class="tk-plain link"
						onclick={() => {
							renameTo = crew.name;
							renaming = true;
						}}>rename</button
					>
				</h2>
			{/if}
			<p class="terms">
				{discount(crew.tier)} · qualify by {day(crew.tier.deadline)}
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
					<small>lit on days everyone codes {me.flameMinutes}+ minutes</small>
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
						<span class="pill pill--{m.status}">{STATUS_TEXT[m.status]}</span>
					</div>
					<p class="hours">
						<strong>{hours(m.shippedHours)}</strong><span class="of">/{me.targetHours}h shipped</span>
					</p>
					<p class="small">{hours(m.approvedHours)}h approved · {hours(m.trackedHours)}h tracked</p>
					{#if m.removable}
						<p class="small idle">
							No {me.flameMinutes}-minute day in a week.
							<button type="button" class="tk-plain link" disabled={busy} onclick={() => remove(m)}>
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
					<button type="button" class="cta cta--small" onclick={copyInvite}>copy</button>
				</div>
			</section>
		{/if}

		{#if crew.groupDm}
			<p class="small">Your crew has a Slack group DM with the Fih, who posts check-ins there every Monday.</p>
		{/if}

		<div class="leave">
			<button type="button" class="cta cta--ghost cta--small" disabled={busy} onclick={leave}>
				{confirming === 'leave' ? 'yes, leave the crew' : 'leave crew'}
			</button>
			{#if confirming === 'leave'}
				<button type="button" class="tk-plain link" onclick={() => (confirming = null)}>stay</button>
			{/if}
		</div>
	{:else if showInvite}
		<!-- ===== an invite link ===== -->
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
					Qualify by {day(invite.tier.deadline)} together and everyone gets a {discount(invite.tier)}.
				</p>
				{#if invite.full}
					<p class="bad">That crew is full.</p>
				{:else if !invite.tier.signupOpen}
					<p class="bad">Signup for that deadline has closed.</p>
				{:else if blocked}
					<p class="bad">{blocked}</p>
				{:else}
					<button type="button" class="cta cta--light" disabled={busy} onclick={() => code && join(code)}>
						join crew
					</button>
					<p class="fine">Your crew sees your name, avatar and hours.</p>
				{/if}
			{:else if inviteError}
				<p class="bad">{inviteError}</p>
			{:else}
				<p class="lede">loading the crew…</p>
			{/if}
			<button type="button" class="tk-plain link" onclick={() => (ignoreInvite = true)}>start my own instead</button>
		</section>
	{:else if blocked || openTiers.length === 0}
		<p class="tk-card notice">{blocked ?? 'Signup for every crew deadline has closed.'}</p>
	{:else}
		<!-- ===== start a crew ===== -->
		<section class="tk-card panel pitch">
			<div class="panel-text">
				<h2 class="big">come to Japan with your crew</h2>
				<p class="lede">Code with friends, get discounts.</p>
			</div>
			<div class="panel-art"><CrewArt filled={3} /></div>
		</section>

		<fieldset class="pick">
			<legend>pick your deadline</legend>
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
						<span class="radio" aria-hidden="true"></span>
						<span class="tier-text">
							<strong>{discount(t)}</strong>
							<span>{t.signupOpen ? `qualify by ${day(t.deadline)}` : 'signup closed'}</span>
						</span>
					</label>
				{/each}
			</div>
		</fieldset>

		<button type="button" class="cta" disabled={busy} onclick={start}>start a crew</button>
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

	{#if error}
		<p class="bad-text" role="alert">{error}</p>
	{:else if note}
		<p class="status" role="status">{note}</p>
	{/if}

	{#if me && me.pastCrews.length > 0}
		<section class="past">
			<h3>Past crews</h3>
			<ul>
				{#each me.pastCrews as p (p.crewId)}
					<li>
						<span>{p.name} <small>qualify by {day(p.tier.deadline)}</small></span>
						<span>
							{PAST_TEXT[p.status] ?? p.status}
							{#if p.status === 'made_it'}
								<span class="pill" class:pill--approved={p.discountGiven}>
									{p.discountGiven ? `${p.tier.discountHours}h added` : `${p.tier.discountHours}h coming`}
								</span>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>

<style>
	/* The window turns the theme's blues tan, which left this pale. It brings
	   its own colours instead: the grass green, darkened, with white text,
	   and dark brown text on the cream. */
	.crew-ui {
		--leaf: #3f7d1a;
		--leaf-2: #4f9124;
		--leaf-dark: #2a5a0f;
		--leaf-pale: #e4f3d2;
		--dark: #3d2a12;
		--soft: #6b5434;
		--card-shadow: #d9b57c;
		font-family: var(--font-judson), Georgia, serif;
		font-size: 19px;
		color: var(--dark);
	}

	.small,
	small {
		font-size: 16px;
	}

	.muted {
		color: var(--soft);
	}

	/* ---- buttons ----
	   The theme draws each button's box from --box-fill and --box-shadow.
	   .crew-ui outranks the theme's .tk button rules. */
	.crew-ui .cta {
		--box-fill: var(--leaf);
		--box-shadow: -6px 5px 0 var(--leaf-dark);
		margin: 0 14px 12px 8px;
		padding: 15px 34px 12px;
		font: 700 26px/1.1 var(--font-judson), Georgia, serif;
		color: #fff;
	}

	.crew-ui .cta--ghost {
		--box-fill: #fff;
		--box-shadow: -6px 5px 0 var(--card-shadow);
		color: var(--dark);
	}

	/* on the green panel */
	.crew-ui .cta--light {
		--box-fill: #fff;
		--box-shadow: -6px 5px 0 var(--leaf-dark);
		color: var(--leaf);
	}

	.crew-ui .cta--small {
		padding: 10px 24px 8px;
		font-size: 20px;
	}

	.crew-ui .link {
		margin: 0 0 0 6px;
		font: 700 17px var(--font-judson), Georgia, serif;
		color: var(--leaf);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.crew-ui .panel .link {
		color: #fff;
	}

	/* one more :not than the theme's input rule, so this one wins */
	.crew-ui input:not([type='radio']):not([type='checkbox']):not([type='file']) {
		margin: 0 !important;
		background: #fff;
		font: 700 19px var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	/* ---- the green panel (the pitch, an invite) ---- */
	.panel {
		--box-fill: linear-gradient(135deg, var(--leaf-2) 0%, var(--leaf) 55%, var(--leaf-dark) 100%);
		--box-shadow: -9px 7px 0 var(--leaf-dark);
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
		width: clamp(110px, 16vw, 156px);
		aspect-ratio: 1;
		overflow: hidden;
		border: 5px solid #fff;
		border-radius: 22px 18px 20px 24px / 20px 24px 18px 22px;
	}

	.big {
		margin: 0 0 10px;
		font: 700 clamp(36px, 5vw, 52px) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow: -3px 3px 0 var(--leaf-dark);
		overflow-wrap: anywhere;
	}

	.kicker {
		margin: 0 0 6px;
		font-size: 18px;
		font-weight: 700;
		color: var(--leaf-pale);
	}

	.lede {
		margin: 0 0 14px;
		font-size: 23px;
		line-height: 1.3;
		color: #fff;
	}

	.pitch .lede {
		margin: 0;
	}

	.fine {
		margin: 4px 0 0 8px;
		font-size: 17px;
	}

	.panel .fine {
		color: #fff;
	}

	.bad {
		margin: 0 0 12px;
		font-size: 20px;
		font-weight: 700;
		color: #fff;
	}

	/* ---- the deadlines, as cards to pick from ---- */
	.pick {
		margin: 0 0 24px;
	}

	.crew-ui .pick legend {
		margin: 0 0 12px 4px;
		font: 700 26px/1.1 var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	.tier-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
		gap: 18px 16px;
		padding-left: 8px;
	}

	.tier {
		--box-fill: #fff;
		--box-shadow: -6px 5px 0 var(--card-shadow);
		position: relative;
		isolation: isolate;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 16px 18px 14px;
		color: var(--dark);
		font-weight: 400;
		cursor: var(--cursor-hand);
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

	.tier:hover:not(.closed, .on) {
		transform: translateY(-3px);
		--box-shadow: -6px 7px 0 var(--leaf);
	}

	.tier.on {
		--box-fill: var(--leaf);
		--box-shadow: -6px 5px 0 var(--leaf-dark);
		color: #fff;
	}

	.tier.closed {
		opacity: 0.5;
		cursor: default;
	}

	/* the real radio stays for keyboards and screen readers; .radio draws it */
	.tier input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.tier:has(input:focus-visible) {
		outline: 3px solid var(--dark);
		outline-offset: 4px;
	}

	.radio {
		flex: none;
		width: 24px;
		height: 24px;
		border: 3px solid #c4a06a;
		border-radius: 50%;
		background: #fff;
	}

	.tier:hover:not(.closed) .radio {
		border-color: var(--leaf);
	}

	.tier.on .radio {
		border-color: #fff;
		background: var(--leaf);
		box-shadow: inset 0 0 0 4px #fff;
	}

	.tier-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.tier-text strong {
		font-size: 22px;
		line-height: 1.15;
	}

	.tier-text span {
		font-size: 18px;
	}

	.code-row {
		display: flex;
		flex-direction: row;
		align-items: center;
		max-width: 420px;
		margin: 14px 0 0 8px;
	}

	.code-row .cta {
		margin: 0 0 0 14px;
	}

	/* ---- in a crew ---- */
	.crew-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 4px 24px;
		margin-bottom: 18px;
	}

	.crew-name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 12px;
		margin: 0;
		font: 700 clamp(34px, 4.4vw, 44px) / 1.05 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--dark);
		overflow-wrap: anywhere;
	}

	/* the crew's deadline, on the right of its name */
	.terms {
		margin: 0;
		font-size: 19px;
		word-spacing: 2px;
	}

	.terms b {
		white-space: nowrap;
		color: var(--leaf);
	}

	.rename {
		flex-direction: row !important;
		align-items: center;
		max-width: none !important;
	}

	.rename input {
		max-width: 360px;
	}

	.rename .cta {
		margin: 0 4px 0 14px;
	}

	/* a plain note: the box, without the drop shadow */
	.crew-ui .notice {
		--box-shadow: 0 0 0 transparent;
		margin: 0 0 22px 10px;
		padding: 16px 20px 14px;
		font-size: 19px;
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
		line-height: 1.15;
		font-weight: 700;
	}

	.flame-count strong {
		font-size: 40px;
		font-variant-numeric: tabular-nums;
	}

	.flame-count small {
		display: block;
		font-weight: 400;
		color: var(--soft);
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
		color: var(--soft);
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
		--box-shadow: -6px 5px 0 var(--card-shadow);
		padding: 18px 18px 12px;
	}

	/* the status pill drops under the name when the card is narrow */
	.who {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		margin-bottom: 8px;
	}

	.who > div {
		flex: 1 1 150px;
		min-width: 0;
	}

	.who p {
		margin: 0;
	}

	.name {
		font-size: 21px;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.you-tag {
		margin-left: 4px;
		font-weight: 400;
		color: var(--soft);
	}

	.coded {
		font-weight: 700;
		color: var(--leaf);
	}

	/* shipped hours as a number, not a bar */
	.hours {
		margin: 6px 0 0;
		line-height: 1;
	}

	.hours strong {
		font-size: 38px;
		font-variant-numeric: tabular-nums;
	}

	.hours .of {
		margin-left: 2px;
		font-size: 18px;
		font-weight: 700;
	}

	.member p.small {
		margin: 6px 0 0;
		color: var(--soft);
	}

	.idle .link {
		font-size: 16px;
	}

	.pill {
		flex: none;
		padding: 4px 12px 3px;
		border-radius: 999px;
		background: #f6ecd9;
		font-size: 16px;
		font-weight: 700;
		white-space: nowrap;
	}

	.pill--awaiting_review {
		background: var(--leaf-pale);
		color: var(--leaf-dark);
	}

	.pill--approved {
		background: var(--leaf);
		color: #fff;
	}

	.pill--missed {
		background: #fbe0df;
		color: #a3302b;
	}

	/* ---- invite ---- */
	.invite {
		margin: 0 0 20px;
	}

	.crew-ui h3 {
		margin: 0 0 2px;
		font: 700 24px/1.15 var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	.invite-row {
		display: flex;
		align-items: center;
		margin-top: 8px;
	}

	.invite-row input {
		font-size: 17px !important;
	}

	.invite-row .cta {
		margin: 0 0 0 14px;
	}

	.leave {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 16px;
	}

	.leave .cta {
		margin: 0 0 6px 8px;
	}

	/* ---- an invite link ---- */
	.invite-preview {
		display: block;
	}

	.invite-preview .cta {
		margin: 4px 0 8px 6px;
	}

	.invite-preview > .link {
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

	/* ---- messages, past crews ---- */
	.status,
	.bad-text {
		margin: 10px 0 0 8px;
		font-size: 18px;
		font-weight: 700;
	}

	.status {
		color: var(--leaf);
	}

	.bad-text {
		color: #a3302b;
	}

	.past {
		margin-top: 32px;
	}

	.past ul {
		margin: 8px 0 0;
		padding: 0;
		list-style: none;
	}

	.past li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 4px 16px;
		padding: 10px 0;
		border-bottom: 2px dashed #e1c99d;
	}

	.past small {
		margin-left: 6px;
		color: var(--soft);
	}

	/* On a phone the page has to get to the button fast: no picture in the
	   pitch and smaller type. */
	@media (max-width: 560px) {
		.panel {
			margin-bottom: 24px;
			padding: 22px 18px 20px;
		}

		.pitch .panel-art {
			display: none;
		}

		.big {
			font-size: 34px;
		}

		.lede {
			font-size: 20px;
		}

		.crew-ui .pick legend {
			font-size: 23px;
		}

		.tier-grid {
			gap: 14px;
		}

		.crew-ui .cta:not(.cta--small) {
			width: calc(100% - 14px);
			margin-right: 0;
		}
	}
</style>
