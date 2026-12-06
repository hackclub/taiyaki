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
	// the invite button says "copied!" for a moment
	let copied = $state(false);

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

	// The pass's stub: days left while there's something to count down to,
	// otherwise how it ended.
	const stub = $derived.by((): { count?: number; label: string } => {
		if (!crew) return { label: '' };
		if (crew.status === 'active') {
			const n = daysLeft(crew.tier.deadline);
			return { count: n, label: n === 1 ? 'day left' : 'days left' };
		}
		if (crew.status === 'forming') {
			const n = daysLeft(crew.tier.signupClosesAt);
			return { count: n, label: n === 1 ? 'day to fill a seat' : 'days to fill a seat' };
		}
		return { label: CREW_STATUS_TEXT[crew.status] ?? crew.status };
	});

	// who the flame is still waiting on today
	const flameToday = $derived.by(() => {
		if (!crew) return '';
		if (crew.flame.litToday) return 'lit today. everyone coded!';
		const waiting = crew.members
			.filter((m) => !m.codedToday)
			.map((m) => (m.isYou ? 'you' : (m.displayName ?? 'someone')));
		return `today it's waiting on ${list(waiting)}`;
	});

	// open places, drawn as empty seats while people can still join
	const emptySeats = $derived(crew?.canInvite && me ? Math.max(0, me.maxSize - crew.members.length) : 0);
	const seatLine = $derived.by(() => {
		if (!crew || !me) return '';
		const closes = day(crew.tier.signupClosesAt);
		if (crew.status === 'forming') return `your crew needs ${me.minSize - crew.members.length} more by ${closes}`;
		return `anyone with your link can join until ${closes}`;
	});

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
		note = null;
		try {
			await navigator.clipboard.writeText(inviteLink);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			note = `Copy this link to send it: ${inviteLink}`;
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

	// "a", "a and b", "a, b and c"
	function list(xs: string[]) {
		if (xs.length <= 1) return xs[0] ?? '';
		return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
	}

	const initial = (name: string | null | undefined) => name?.trim()[0] ?? '?';
	const discount = (t: Tier) => `${t.discountHours}-hour discount`;

	// only the statuses worth a label; "on the way" is everyone, most days
	const STATUS_TEXT: Record<Member['status'], string> = {
		in_progress: '',
		awaiting_review: 'in review',
		approved: 'made it!',
		missed: "didn't make it",
	};

	const CREW_STATUS_TEXT: Record<string, string> = {
		waiting: 'in review',
		made_it: 'made it!',
		missed: 'missed it',
		unformed: "didn't form",
	};

	const PAST_TEXT: Record<string, string> = {
		waiting: 'everyone qualified, hours in review',
		made_it: 'made it!',
		missed: "didn't make it",
	};
</script>

<h1>Crew</h1>

<!-- Its own colours: vermilion (a torii gate's red, for the trip to Japan)
     with white, dark brown on the cream, and Judson for everything but the
     big headlines, which reads far better than the drawn font at body sizes.
     Your crew is a boarding pass to the event. -->
<div class="crew-ui">
	{#if !me}
		<p class="muted">loading…</p>
	{:else if crew}
		<!-- ===== in a crew ===== -->
		{#if code && code !== crew.inviteCode}
			<p class="tk-card notice">You're already in a crew. Leave it first to join a different one.</p>
		{/if}

		<section class="pass" aria-label="Your crew">
			<div class="pass-main">
				<div class="pass-art"><CrewArt filled={crew.members.length} /></div>
				<div class="pass-body">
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
					<dl class="fields">
						<div><dt>to</dt><dd>Osaka</dd></div>
						<div><dt>qualify by</dt><dd>{day(crew.tier.deadline)}</dd></div>
						<div><dt>discount</dt><dd>{crew.tier.discountHours} hours each</dd></div>
						<div><dt>crew</dt><dd>{crew.members.length} of {me.maxSize}</dd></div>
					</dl>
				</div>
			</div>
			<div class="pass-stub" class:word={stub.count === undefined}>
				{#if stub.count !== undefined}<strong>{stub.count}</strong>{/if}
				<span>{stub.label}</span>
			</div>
		</section>

		{#if crew.status !== 'forming'}
			<section class="flame" aria-label="Crew flame">
				<Flame lit={crew.flame.litToday} size="48px" />
				<div class="flame-text">
					<p class="flame-title"><strong>{crew.flame.streak}</strong>-day crew flame</p>
					<p class="small">lit on days you all code {me.flameMinutes}+ minutes</p>
					<p class="small today-line" class:lit={crew.flame.litToday}>{flameToday}</p>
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
		{/if}

		<section class="tk-card manifest" aria-label="Your crew's hours">
			<div class="manifest-head">
				<h3>on board</h3>
				<p class="small">everyone ships {me.targetHours}h by {day(crew.tier.deadline)}</p>
			</div>
			<ul>
				{#each crew.members as m (m.memberId)}
					<li class="seat">
						<span class="face" aria-hidden="true">
							{initial(m.displayName)}
							<Avatar src={m.avatarUrl} size="48px" alt="" />
						</span>
						<div class="seat-who">
							<p class="name">
								{m.displayName ?? 'someone'}
								{#if m.isYou}<small class="you-tag">(you)</small>{/if}
							</p>
							<p class="small today" class:lit={m.codedToday}>
								<Flame lit={m.codedToday} size="17px" />
								{m.codedToday ? 'coded today' : 'not yet today'}
								<span class="sep">·</span>
								{m.daysCodedThisWeek}/7 days this week
							</p>
							{#if m.removable}
								<p class="small">
									No {me.flameMinutes}-minute day in a week.
									<button type="button" class="tk-plain link" disabled={busy} onclick={() => remove(m)}>
										{confirming === `remove-${m.memberId}` ? 'yes, remove them' : 'remove from crew'}
									</button>
								</p>
							{/if}
						</div>
						{#if STATUS_TEXT[m.status]}
							<span class="pill pill--{m.status}">{STATUS_TEXT[m.status]}</span>
						{/if}
						<p class="seat-hours">
							<span class="num"><strong>{hours(m.shippedHours)}</strong>/{me.targetHours}h</span>
							<small>{hours(m.approvedHours)}h approved · {hours(m.trackedHours)}h tracked</small>
						</p>
					</li>
				{/each}
				{#each { length: emptySeats }, i}
					<li class="seat seat--empty">
						<span class="face face--empty" aria-hidden="true">+</span>
						<div class="seat-who">
							<p class="name">empty seat</p>
							{#if i === 0}<p class="small">{seatLine}</p>{/if}
						</div>
						{#if i === 0}
							<button type="button" class="cta cta--small" onclick={copyInvite}>
								{copied ? 'copied!' : 'copy invite link'}
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</section>

		<div class="foot">
			{#if crew.groupDm}
				<p class="small">The Fih posts check-ins in your Slack group DM every Monday.</p>
			{/if}
			<p class="small">
				<button type="button" class="tk-plain link" disabled={busy} onclick={leave}>
					{confirming === 'leave' ? 'yes, leave the crew' : 'leave crew'}
				</button>
				{#if confirming === 'leave'}
					<button type="button" class="tk-plain link" onclick={() => (confirming = null)}>stay</button>
				{/if}
			</p>
		</div>
	{:else if showInvite}
		<!-- ===== an invite link ===== -->
		<section class="pass" aria-label="Your invite">
			<div class="pass-main">
				<div class="pass-body">
					{#if invite}
						<p class="kicker">you're invited</p>
						<h2 class="big">join {invite.name}</h2>
						<ul class="faces">
							{#each invite.members as m, i (i)}
								<li>
									<span class="face face--small" aria-hidden="true">
										{initial(m.displayName)}
										<Avatar src={m.avatarUrl} size="40px" alt="" />
									</span>
									{m.displayName ?? 'someone'}
								</li>
							{/each}
						</ul>
						<p class="lede">Qualify by {day(invite.tier.deadline)} together and everyone gets a {discount(invite.tier)}.</p>
						{#if invite.full}
							<p class="bad-text">That crew is full.</p>
						{:else if !invite.tier.signupOpen}
							<p class="bad-text">Signup for that deadline has closed.</p>
						{:else if blocked}
							<p class="bad-text">{blocked}</p>
						{:else}
							<button type="button" class="cta" disabled={busy} onclick={() => code && join(code)}>join crew</button>
							<p class="fine">Your crew sees your name, avatar and hours.</p>
						{/if}
					{:else if inviteError}
						<p class="bad-text">{inviteError}</p>
					{:else}
						<p class="lede">loading the crew…</p>
					{/if}
					<button type="button" class="tk-plain link start-own" onclick={() => (ignoreInvite = true)}>
						start my own instead
					</button>
				</div>
			</div>
			{#if invite}
				<div class="pass-stub">
					<strong>{invite.tier.discountHours}</strong>
					<span>hour discount</span>
				</div>
			{/if}
		</section>
	{:else if blocked || openTiers.length === 0}
		<p class="tk-card notice">{blocked ?? 'Signup for every crew deadline has closed.'}</p>
	{:else}
		<!-- ===== start a crew ===== -->
		<section class="pass pitch">
			<div class="pass-main">
				<div class="pass-body">
					<h2 class="big">come to Japan with your crew</h2>
					<p class="lede">Code with friends, get discounts.</p>
				</div>
			</div>
			<div class="pass-stub">
				<div class="stub-art"><CrewArt filled={3} /></div>
			</div>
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
	/* The window turns the theme's blues tan, which left this pale, so it
	   brings its own: vermilion with white text, and dark brown on the cream
	   and on white. */
	.crew-ui {
		--accent: #d63c22;
		--accent-deep: #9c2a14;
		--accent-pale: #fde3da;
		--dark: #3d2a12;
		--soft: #6b5434;
		--card-shadow: #d9b57c;
		--line: #eadbc0;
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
		--box-fill: var(--accent);
		--box-shadow: -6px 5px 0 var(--accent-deep);
		margin: 0 14px 12px 8px;
		padding: 15px 34px 12px;
		font: 700 26px/1.1 var(--font-judson), Georgia, serif;
		color: #fff;
	}

	.crew-ui .cta--small {
		padding: 10px 22px 8px;
		font-size: 19px;
	}

	.crew-ui .link {
		margin: 0 0 0 6px;
		font: 700 17px var(--font-judson), Georgia, serif;
		color: var(--accent-deep);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	/* one more :not than the theme's input rule, so this one wins */
	.crew-ui input:not([type='radio']):not([type='checkbox']):not([type='file']) {
		margin: 0 !important;
		background: #fff;
		font: 700 19px var(--font-judson), Georgia, serif;
		color: var(--dark);
	}

	/* ---- the boarding pass ----
	   White on the left, a vermilion stub on the right, with a notch cut out
	   of the top and bottom where they meet and a dashed tear line. On a
	   phone the stub moves underneath. */
	.pass {
		--notch: 12px;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		margin: 0 0 28px 10px;
		filter: drop-shadow(-8px 6px 0 var(--card-shadow));
	}

	.pass-main {
		display: flex;
		align-items: center;
		gap: 22px;
		min-width: 0;
		padding: 24px 28px 22px;
		background: #fff;
		border-radius: 18px 0 0 15px / 16px 0 0 18px;
		mask:
			radial-gradient(circle var(--notch) at 100% 0, #0000 98%, #000) top / 100% 51% no-repeat,
			radial-gradient(circle var(--notch) at 100% 100%, #0000 98%, #000) bottom / 100% 51% no-repeat;
	}

	.pass-stub {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-width: 150px;
		padding: 20px 26px;
		background: var(--accent);
		border-radius: 0 16px 18px 0 / 0 18px 15px 0;
		color: #fff;
		text-align: center;
		mask:
			radial-gradient(circle var(--notch) at 0 0, #0000 98%, #000) top / 100% 51% no-repeat,
			radial-gradient(circle var(--notch) at 0 100%, #0000 98%, #000) bottom / 100% 51% no-repeat;
	}

	.pass-stub::before {
		content: '';
		position: absolute;
		top: calc(var(--notch) + 6px);
		bottom: calc(var(--notch) + 6px);
		left: 0;
		border-left: 3px dashed rgb(255 255 255 / 0.6);
	}

	/* Judson: the drawn font's numbers are hard to tell apart this big */
	.pass-stub strong {
		font: 700 64px/0.95 var(--font-judson), Georgia, serif;
		text-shadow: -3px 3px 0 var(--accent-deep);
		font-variant-numeric: tabular-nums;
	}

	.pass-stub span {
		font-size: 17px;
		font-weight: 700;
		line-height: 1.15;
	}

	/* how it ended, in place of a countdown */
	.pass-stub.word span {
		font: 700 32px/1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		text-shadow: -2px 2px 0 var(--accent-deep);
	}

	.pass-body {
		flex: 1;
		min-width: 0;
	}

	.pass-art {
		flex: none;
		width: 96px;
		aspect-ratio: 1;
		overflow: hidden;
		border: 4px solid #cd9856;
		border-radius: 16px 13px 15px 17px / 15px 17px 13px 16px;
	}

	.stub-art {
		width: clamp(104px, 14vw, 140px);
		aspect-ratio: 1;
		overflow: hidden;
		border: 5px solid #fff;
		border-radius: 20px 16px 18px 22px / 18px 22px 16px 20px;
	}

	.crew-name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 12px;
		margin: 0;
		font: 700 clamp(34px, 4.4vw, 46px) / 1.05 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--dark);
		overflow-wrap: anywhere;
	}

	/* the pass's printed fields */
	.fields {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 30px;
		margin: 14px 0 0;
	}

	.fields div {
		display: flex;
		flex-direction: column;
	}

	.fields dt {
		font-size: 14px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--soft);
	}

	.fields dd {
		margin: 0;
		font-size: 22px;
		font-weight: 700;
		line-height: 1.15;
		color: var(--dark);
	}

	.big {
		margin: 0 0 8px;
		font: 700 clamp(36px, 5vw, 54px) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--accent);
		overflow-wrap: anywhere;
	}

	.kicker {
		margin: 0 0 4px;
		font-size: 15px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--soft);
	}

	.lede {
		margin: 0 0 14px;
		font-size: 23px;
		line-height: 1.3;
	}

	.pitch .lede {
		margin: 0;
	}

	.fine {
		margin: 4px 0 0 8px;
		font-size: 17px;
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
		--box-shadow: -6px 7px 0 var(--accent);
	}

	.tier.on {
		--box-fill: var(--accent);
		--box-shadow: -6px 5px 0 var(--accent-deep);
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
		border-color: var(--accent);
	}

	.tier.on .radio {
		border-color: #fff;
		background: var(--accent);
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

	/* ---- the flame ---- */
	.flame {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 18px;
		margin: 0 0 26px 8px;
	}

	.flame-text {
		flex: 1 1 160px;
		min-width: 0;
	}

	.flame-title {
		margin: 0;
		font-size: 22px;
		font-weight: 700;
		line-height: 1.1;
	}

	.flame-title strong {
		font-size: 36px;
		font-variant-numeric: tabular-nums;
	}

	.flame-text .small {
		margin: 2px 0 0;
		color: var(--soft);
	}

	.flame-text .today-line {
		font-weight: 700;
		color: var(--dark);
	}

	.flame-text .today-line.lit {
		color: #c2410c;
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

	/* ---- who's on board: one white card, a row per seat ---- */
	.crew-ui .manifest {
		--box-shadow: -8px 6px 0 var(--card-shadow);
		margin: 0 0 22px 10px;
		padding: 18px 24px 6px;
	}

	.manifest-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 2px 16px;
		margin-bottom: 6px;
	}

	.manifest-head p {
		margin: 0;
		color: var(--soft);
	}

	.manifest ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* picture, name, status, hours; on a phone the status and hours drop
	   under the name */
	.seat {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto;
		align-items: center;
		gap: 6px 16px;
		padding: 14px 0;
		border-top: 2px dashed var(--line);
	}

	/* the first letter of their name, under their picture (the picture
	   draws nothing when there isn't one) */
	.face {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 30% 26% 28% 32% / 28% 32% 26% 30%;
		background: var(--accent-pale);
		color: var(--accent-deep);
		font-size: 24px;
		font-weight: 700;
	}

	.face :global(.avatar) {
		position: absolute;
		inset: 0;
	}

	.face--small {
		width: 40px;
		height: 40px;
		font-size: 20px;
	}

	.face--empty {
		background: none;
		border: 3px dashed #d8c2a0;
		color: #b89a6c;
	}

	.seat-who {
		min-width: 0;
	}

	.seat-who p {
		margin: 0;
	}

	.name {
		font-size: 21px;
		font-weight: 700;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	.seat--empty .name {
		color: var(--soft);
	}

	.seat-who .small {
		margin-top: 2px;
		color: var(--soft);
	}

	.you-tag {
		margin-left: 4px;
		font-weight: 400;
		color: var(--soft);
	}

	.seat-who .today.lit {
		color: #c2410c;
		font-weight: 700;
	}

	.sep {
		margin: 0 2px;
		font-weight: 400;
		color: var(--soft);
	}

	/* shipped hours as a number, not a bar */
	.seat .pill {
		grid-column: 3;
	}

	.seat-hours {
		grid-column: 4;
		margin: 0;
		text-align: right;
		line-height: 1.1;
	}

	.num {
		display: block;
		font-size: 18px;
		font-weight: 700;
	}

	.num strong {
		font-size: 36px;
		font-variant-numeric: tabular-nums;
	}

	.seat-hours small {
		color: var(--soft);
	}

	.seat .cta {
		grid-column: 3 / -1;
		justify-self: end;
		margin: 0 4px 6px 0;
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

	.pill--approved {
		background: var(--accent);
		color: #fff;
	}

	.pill--missed {
		background: #ece6dc;
		color: var(--soft);
	}

	.foot {
		margin: 0 0 0 10px;
	}

	.foot p {
		margin: 0 0 6px;
		color: var(--soft);
	}

	.foot .link {
		margin: 0 10px 0 0;
		font-size: 16px;
	}

	/* ---- an invite link ---- */
	.faces {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 22px;
		margin: 6px 0 14px;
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

	.pass .cta {
		margin: 4px 0 8px 6px;
	}

	.start-own {
		display: block;
		margin: 12px 0 0 !important;
	}

	/* ---- messages, past crews ---- */
	.status,
	.bad-text {
		margin: 10px 0 0 8px;
		font-size: 18px;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.status {
		color: var(--dark);
	}

	.bad-text {
		color: #a3302b;
	}

	.crew-ui h3 {
		margin: 0;
		font: 700 24px/1.15 var(--font-judson), Georgia, serif;
		color: var(--dark);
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

	/* On a phone the stub moves under the pass, the tear line runs across,
	   and the pass loses its picture. */
	@media (max-width: 560px) {
		.pass {
			grid-template-columns: minmax(0, 1fr);
			margin-bottom: 24px;
		}

		.pass-main {
			padding: 20px 18px 18px;
			border-radius: 18px 15px 0 0 / 16px 18px 0 0;
			mask:
				radial-gradient(circle var(--notch) at 0 100%, #0000 98%, #000) left / 51% 100% no-repeat,
				radial-gradient(circle var(--notch) at 100% 100%, #0000 98%, #000) right / 51% 100% no-repeat;
		}

		.pass-stub {
			flex-direction: row;
			align-items: baseline;
			gap: 10px;
			min-width: 0;
			padding: 14px 18px 12px;
			border-radius: 0 0 18px 15px / 0 0 16px 18px;
			mask:
				radial-gradient(circle var(--notch) at 0 0, #0000 98%, #000) left / 51% 100% no-repeat,
				radial-gradient(circle var(--notch) at 100% 0, #0000 98%, #000) right / 51% 100% no-repeat;
		}

		.pass-stub::before {
			top: 0;
			bottom: auto;
			left: calc(var(--notch) + 6px);
			right: calc(var(--notch) + 6px);
			border-left: 0;
			border-top: 3px dashed rgb(255 255 255 / 0.6);
		}

		.pass-stub strong {
			font-size: 46px;
		}

		.pass-art {
			display: none;
		}

		.pitch .pass-stub {
			padding: 10px 18px;
		}

		.stub-art {
			width: 64px;
			border-width: 3px;
			border-radius: 14px 11px 13px 15px / 13px 15px 11px 14px;
		}

		.tier {
			padding: 12px 16px 10px;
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

		.crew-ui .manifest {
			padding: 14px 16px 4px;
		}

		.seat {
			grid-template-columns: auto minmax(0, 1fr);
			gap: 6px 12px;
		}

		.seat .face {
			align-self: start;
		}

		.seat .pill,
		.seat-hours,
		.seat .cta {
			grid-column: 2;
			justify-self: start;
			text-align: left;
		}

		.crew-ui .seat .cta {
			margin: 4px 0 6px 6px;
			padding: 10px 16px 8px;
			font-size: 18px;
			white-space: nowrap;
		}

		.crew-ui .cta:not(.cta--small) {
			width: calc(100% - 14px);
			margin-right: 0;
		}
	}
</style>
