<script lang="ts">
	import { onMount } from 'svelte';
	import { Flame, RefreshCw, Shuffle, UsersRound } from 'lucide-svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { Button, Card, Select, TextField } from '#lib/components/index.ts';
	import { toast } from '#lib/toastStore.ts';

	type Data = components['schemas']['AdminCrewsResponse'];
	type Crew = components['schemas']['AdminCrewResponse'];
	type Member = components['schemas']['AdminCrewMemberResponse'];
	type CrewStatus = Crew['status'];

	// matches CREW_TARGET_HOURS in the backend's crew-rules.ts
	const TARGET_HOURS = 75;
	const TZ = 'America/New_York';

	const CREW_STATUS: Record<CrewStatus, { label: string; tone: string; order: number }> = {
		made_it: { label: 'Made it', tone: 'bg-ds-green-bg text-ds-green', order: 0 },
		waiting: { label: 'Waiting on review', tone: 'bg-amber-500/15 text-amber-600 dark:text-amber-300', order: 1 },
		active: { label: 'Active', tone: 'bg-ds-accent-bg text-ds-accent', order: 2 },
		forming: { label: 'Forming', tone: 'bg-ds-surface2 text-ds-text', order: 3 },
		missed: { label: 'Missed', tone: 'bg-ds-red-bg text-ds-red', order: 4 },
		unformed: { label: 'Broke up', tone: 'bg-ds-surface2 text-ds-text-tertiary', order: 5 },
	};

	const MEMBER_STATUS: Record<Member['status'], string> = {
		in_progress: 'In progress',
		awaiting_review: 'Shipped 75h, in review',
		approved: 'Approved',
		missed: 'Missed',
	};

	const LEFT_REASON: Record<NonNullable<Member['leftReason']>, string> = {
		left: 'left',
		removed: 'removed by crewmates',
		admin: 'removed by an admin',
	};

	let data = $state<Data | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let busy = $state<string | null>(null);
	let matching = $state(false);

	let tierFilter = $state('all');
	// "live" is everything but crews that never formed or broke up
	let statusFilter = $state('live');
	let search = $state('');

	// "Sprint (Dec 20)", so nobody has to remember which name is which date
	const tierLabels = $derived(
		new Map((data?.summary.tiers ?? []).map((t) => [t.tier, `${t.name} (${date(t.deadline)})`])),
	);

	// Members whose crew made it and who haven't had their hours yet: the
	// one list admins have to act on.
	const toGive = $derived(
		(data?.crews ?? []).flatMap((crew) =>
			crew.members
				.filter((m) => m.discountOwed && !m.discountGivenAt)
				.map((member) => ({ crew, member })),
		),
	);

	const crews = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return (data?.crews ?? [])
			.filter((c) => tierFilter === 'all' || c.tier === tierFilter)
			.filter((c) =>
				statusFilter === 'all'
					? true
					: statusFilter === 'live'
						? c.status !== 'unformed'
						: c.status === statusFilter,
			)
			.filter((c) => !q || matches(c, q))
			.sort(
				(a, b) =>
					CREW_STATUS[a.status].order - CREW_STATUS[b.status].order ||
					b.createdAt.localeCompare(a.createdAt),
			);
	});

	function matches(crew: Crew, q: string): boolean {
		const fields = [crew.name, crew.inviteCode, `#${crew.crewId}`];
		for (const m of crew.members) {
			fields.push(name(m), m.email, String(m.userId), m.slackUserId ?? '');
		}
		return fields.some((f) => f.toLowerCase().includes(q));
	}

	function name(m: { displayName: string | null; firstName?: string; lastName?: string; email: string }) {
		const full = `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim();
		return m.displayName ?? (full || m.email);
	}

	function date(value: string): string {
		return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: TZ });
	}

	function dateTime(value: string): string {
		return new Date(value).toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
			timeZone: TZ,
		});
	}

	function hours(n: number): string {
		return n >= 100 ? n.toFixed(0) : n.toFixed(1);
	}

	function pct(n: number): number {
		return Math.min(100, (n / TARGET_HOURS) * 100);
	}

	function errText(error: unknown, fallback: string): string {
		const message = (error as { message?: string | string[] } | null)?.message;
		if (Array.isArray(message)) return message[0] ?? fallback;
		return message || fallback;
	}

	async function load() {
		loading = true;
		loadError = null;
		const { data: res, error } = await api.GET('/api/admin/crews');
		if (error || !res) loadError = 'Failed to load crews';
		else data = res;
		loading = false;
	}

	async function setGiven(crew: Crew, member: Member, given: boolean) {
		if (
			!given &&
			!confirm(`Take back the mark for ${name(member)}? Do this only if the ${crew.discountHours} hours weren't added.`)
		) {
			return;
		}
		busy = `discount-${member.memberId}`;
		const params = { params: { path: { memberId: member.memberId } } };
		const { error } = given
			? await api.POST('/api/admin/crews/members/{memberId}/discount', params)
			: await api.DELETE('/api/admin/crews/members/{memberId}/discount', params);
		busy = null;
		if (error) {
			toast.error(errText(error, "Couldn't save that"));
			return;
		}
		toast.success(given ? `Marked ${crew.discountHours}h given to ${name(member)}` : 'Mark taken back');
		await load();
	}

	async function remove(crew: Crew, member: Member) {
		const finished = crew.status === 'waiting' || crew.status === 'made_it';
		const warning = finished
			? ` The crew's date has passed, so they lose any discount, and the crew's result is worked out again without them.`
			: crew.members.filter((m) => !m.leftAt).length <= 2
				? ' That leaves one person, so the crew breaks up.'
				: '';
		if (!confirm(`Remove ${name(member)} from ${crew.name}?${warning} No Slack message is sent.`)) return;
		busy = `remove-${member.memberId}`;
		const { error } = await api.POST('/api/admin/crews/members/{memberId}/remove', {
			params: { path: { memberId: member.memberId } },
		});
		busy = null;
		if (error) {
			toast.error(errText(error, "Couldn't remove them"));
			return;
		}
		toast.success(`Removed ${name(member)} from ${crew.name}`);
		await load();
	}

	async function runMatching() {
		matching = true;
		const { data: res, error } = await api.POST('/api/admin/crews/match');
		matching = false;
		if (error || !res) {
			toast.error(errText(error, 'Matching failed'));
			return;
		}
		toast.success(
			res.crewsFormed === 0
				? 'No new crews: nobody in the queue could be matched yet'
				: `Formed ${res.crewsFormed} crew${res.crewsFormed === 1 ? '' : 's'}`,
		);
		await load();
	}

	onMount(load);
</script>

<svelte:head>
	<title>Crews · Taiyaki Admin</title>
</svelte:head>

{#snippet crewBadge(status: CrewStatus)}
	<span class="rounded-full px-2 py-0.5 text-[11px] font-semibold {CREW_STATUS[status].tone}">
		{CREW_STATUS[status].label}
	</span>
{/snippet}

{#snippet flags(m: Member)}
	{#if m.isFraud}
		<span class="rounded bg-ds-red-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-ds-red">Fraud</span>
	{/if}
	{#if m.isSus}
		<span class="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-600 dark:text-amber-300">
			Sus
		</span>
	{/if}
	{#if m.hiddenReject}
		<span
			class="rounded bg-ds-red-bg px-1.5 py-0.5 text-[10px] font-bold uppercase text-ds-red"
			title="A ship that counts toward the crew was rejected for fraud without telling them"
		>
			Silent reject
		</span>
	{/if}
{/snippet}

<div class="space-y-4 p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="flex items-center gap-2 text-xl font-bold text-ds-text">
				<UsersRound size={20} />
				Crews
			</h1>
			<p class="mt-1 max-w-3xl text-sm text-ds-text-secondary">
				Groups of 2 or 3 who try to each ship {TARGET_HOURS} hours by a date. When a crew makes it,
				everyone still in it gets hours off their ticket, once their hours are approved. Nothing pays
				out on its own: add the hours by hand, then mark them given here.
			</p>
		</div>
		<Button onclick={load} disabled={loading}>
			<RefreshCw size={14} class={loading ? 'animate-spin' : ''} />
			Refresh
		</Button>
	</div>

	{#if data && !data.summary.fihEnabled}
		<Card class="border-amber-500/40 bg-amber-500/5 p-3 text-sm text-ds-text-secondary">
			The Fih isn't set up, so crews don't get a Slack group DM. Set <code>SLACK_CREW_USER_TOKEN</code> on
			the backend (a user token for the Fih's Slack account).
		</Card>
	{/if}

	{#if loadError}
		<Card class="p-4 text-sm text-ds-red">{loadError}</Card>
	{:else if loading && !data}
		<Card class="p-8 text-center text-sm text-ds-text-secondary">Loading crews…</Card>
	{:else if data}
		<div class="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
			{#each data.summary.tiers as t (t.tier)}
				<Card class="p-4">
					<div class="flex items-baseline justify-between gap-2">
						<p class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">{t.name}</p>
						<p class="text-xs font-semibold text-ds-green">{t.discountHours}h off</p>
					</div>
					<p class="mt-1 text-sm text-ds-text">
						Ship by <strong>{date(t.deadline)}</strong>
					</p>
					<p class="text-xs text-ds-text-tertiary">
						{new Date(t.signupClosesAt).getTime() > Date.now() ? 'Signup closes' : 'Signup closed'}
						{date(t.signupClosesAt)}
					</p>
					<p class="mt-2 text-sm tabular-nums text-ds-text-secondary">
						<strong class="text-ds-text">{t.crews}</strong> crews ·
						<strong class="text-ds-text">{t.members}</strong> people ·
						<strong class="text-ds-text">{t.queued}</strong> queued
					</p>
				</Card>
			{/each}
			<Card class="p-4">
				<p class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">Discount hours</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{data.summary.discountHoursOwed}h</p>
				<p class="text-xs text-ds-text-tertiary">still to give</p>
				<p class="mt-2 text-sm tabular-nums text-ds-text-secondary">
					<strong class="text-ds-text">{data.summary.discountHoursGiven}h</strong> given so far
				</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">Looking for a crew</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{data.queue.length}</p>
				<p class="text-xs text-ds-text-tertiary">matched every 15 minutes</p>
			</Card>
		</div>

		{#if toGive.length > 0}
			<Card class="overflow-hidden border-ds-green/40">
				<div class="border-b border-ds-border px-4 py-3">
					<h2 class="text-sm font-semibold text-ds-text">Discounts to give ({toGive.length})</h2>
					<p class="text-xs text-ds-text-secondary">
						Their crew made it and their hours are approved. Add the hours to their ticket, then mark it
						given.
					</p>
				</div>
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr
								class="border-b border-ds-border bg-ds-surface2/50 text-left text-[11px] uppercase tracking-wide text-ds-text-secondary"
							>
								<th class="px-3 py-2 font-semibold">Person</th>
								<th class="px-3 py-2 font-semibold">Crew</th>
								<th class="px-3 py-2 text-right font-semibold">Approved</th>
								<th class="px-3 py-2 text-right font-semibold">Discount</th>
								<th class="px-3 py-2"></th>
							</tr>
						</thead>
						<tbody>
							{#each toGive as { crew, member } (member.memberId)}
								<tr class="border-b border-ds-border-divider last:border-b-0">
									<td class="px-3 py-2">
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="font-medium text-ds-text">{name(member)}</span>
											{@render flags(member)}
										</div>
										<div class="text-xs text-ds-text-secondary">
											{member.email} · user #{member.userId}
										</div>
									</td>
									<td class="px-3 py-2">
										<div class="text-ds-text">{crew.name}</div>
										<div class="text-xs text-ds-text-secondary">{crew.tierName}</div>
									</td>
									<td class="px-3 py-2 text-right tabular-nums">{hours(member.approvedHours)}h</td>
									<td class="px-3 py-2 text-right font-semibold tabular-nums">{crew.discountHours}h</td>
									<td class="px-3 py-2 text-right">
										<Button
											variant="approve"
											disabled={busy !== null}
											onclick={() => setGiven(crew, member, true)}
										>
											Mark given
										</Button>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</Card>
		{/if}

		<div class="flex flex-wrap items-center justify-between gap-3 pt-2">
			<h2 class="text-sm font-semibold text-ds-text">
				Crews <span class="font-normal text-ds-text-secondary">({crews.length})</span>
			</h2>
			<div class="flex flex-wrap items-center gap-2">
				<Select bind:value={tierFilter} aria-label="Tier">
					<option value="all">All dates</option>
					{#each data.summary.tiers as t (t.tier)}
						<option value={t.tier}>{tierLabels.get(t.tier)}</option>
					{/each}
				</Select>
				<Select bind:value={statusFilter} aria-label="Status">
					<option value="live">All but broken up</option>
					<option value="all">Everything</option>
					{#each Object.entries(CREW_STATUS) as [key, s] (key)}
						<option value={key}>{s.label}</option>
					{/each}
				</Select>
				<div class="w-64">
					<TextField placeholder="Name, email, user #, invite code…" bind:value={search} />
				</div>
			</div>
		</div>

		{#if crews.length === 0}
			<Card class="p-8 text-center text-sm text-ds-text-secondary">
				{data.crews.length === 0 ? 'Nobody has started a crew yet.' : 'No crews match the filters.'}
			</Card>
		{/if}

		{#each crews as crew (crew.crewId)}
			{@const stillIn = crew.members.filter((m) => !m.leftAt)}
			{@const gone = crew.members.filter((m) => m.leftAt)}
			<Card class="overflow-hidden">
				<div class="flex flex-wrap items-start justify-between gap-3 border-b border-ds-border px-4 py-3">
					<div>
						<div class="flex flex-wrap items-center gap-2">
							<h3 class="text-base font-semibold text-ds-text">{crew.name}</h3>
							{@render crewBadge(crew.status)}
							{#if crew.matched}
								<span class="rounded-full bg-ds-surface2 px-2 py-0.5 text-[11px] text-ds-text-secondary">
									Matched from the queue
								</span>
							{/if}
							{#if crew.status === 'active' && crew.flameStreak > 0}
								<span class="flex items-center gap-0.5 text-xs font-semibold text-orange-500" title="Crew flame">
									<Flame size={13} />
									{crew.flameStreak}
								</span>
							{/if}
						</div>
						<p class="mt-0.5 text-xs text-ds-text-secondary">
							#{crew.crewId} · {crew.tierName}, ship by {date(crew.deadline)} ·
							{crew.discountHours}h off ·
							{crew.formedAt ? `formed ${date(crew.formedAt)}` : `started ${date(crew.createdAt)}`} · code
							<code>{crew.inviteCode}</code>
							{#if crew.slackChannelId}· group DM <code>{crew.slackChannelId}</code>{/if}
						</p>
					</div>
				</div>

				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr
								class="border-b border-ds-border bg-ds-surface2/50 text-left text-[11px] uppercase tracking-wide text-ds-text-secondary"
							>
								<th class="px-3 py-2 font-semibold">Member</th>
								<th class="min-w-48 px-3 py-2 font-semibold">Hours (tracked · shipped · approved)</th>
								<th class="px-3 py-2 font-semibold">Status</th>
								<th class="px-3 py-2 font-semibold">Discount</th>
								<th class="px-3 py-2"></th>
							</tr>
						</thead>
						<tbody>
							{#each [...stillIn, ...gone] as m (m.memberId)}
								<tr class="border-b border-ds-border-divider last:border-b-0 {m.leftAt ? 'opacity-55' : ''}">
									<td class="px-3 py-2 align-top">
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="font-medium text-ds-text">{name(m)}</span>
											{@render flags(m)}
										</div>
										<div class="text-xs text-ds-text-secondary">
											{m.email} · user #{m.userId}
											{#if m.slackUserId}· <code>{m.slackUserId}</code>{:else}· no Slack{/if}
										</div>
										<div class="text-xs text-ds-text-tertiary">
											joined {date(m.joinedAt)}
											{#if m.leftAt && m.leftReason}· {LEFT_REASON[m.leftReason]} {date(m.leftAt)}{/if}
										</div>
									</td>
									<td class="px-3 py-2 align-top">
										<div class="tabular-nums text-ds-text">
											{hours(m.trackedHours)} · {hours(m.shippedHours)} ·
											<strong>{hours(m.approvedHours)}</strong>
											<span class="text-ds-text-tertiary">/ {TARGET_HOURS}h</span>
										</div>
										<div class="relative mt-1 h-1.5 w-full overflow-hidden rounded-full bg-ds-surface2">
											<div
												class="absolute inset-y-0 left-0 rounded-full bg-amber-400/70"
												style="width: {pct(m.shippedHours)}%"
											></div>
											<div
												class="absolute inset-y-0 left-0 rounded-full bg-ds-green"
												style="width: {pct(m.approvedHours)}%"
											></div>
										</div>
										{#if m.pending}
											<div class="mt-0.5 text-[11px] text-ds-text-tertiary">some ships still in review</div>
										{/if}
									</td>
									<td class="px-3 py-2 align-top text-ds-text-secondary">{MEMBER_STATUS[m.status]}</td>
									<td class="px-3 py-2 align-top">
										{#if m.discountGivenAt}
											<div class="text-xs text-ds-green">
												{crew.discountHours}h given {dateTime(m.discountGivenAt)}
											</div>
											{#if m.discountGivenBy}
												<div class="text-xs text-ds-text-tertiary">by {m.discountGivenBy}</div>
											{/if}
											<button
												class="mt-0.5 text-xs text-ds-text-secondary underline hover:text-ds-text disabled:opacity-50"
												disabled={busy !== null}
												onclick={() => setGiven(crew, m, false)}
											>
												Undo
											</button>
										{:else if m.discountOwed}
											<Button
												variant="approve"
												disabled={busy !== null}
												onclick={() => setGiven(crew, m, true)}
											>
												Mark {crew.discountHours}h given
											</Button>
										{:else}
											<span class="text-ds-text-tertiary">—</span>
										{/if}
									</td>
									<td class="px-3 py-2 text-right align-top">
										{#if !m.leftAt && crew.status !== 'unformed'}
											<button
												class="text-xs text-ds-red hover:underline disabled:opacity-50"
												disabled={busy !== null}
												onclick={() => remove(crew, m)}
											>
												Remove
											</button>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</Card>
		{/each}

		<div class="flex flex-wrap items-center justify-between gap-3 pt-2">
			<div>
				<h2 class="text-sm font-semibold text-ds-text">
					Looking for a crew <span class="font-normal text-ds-text-secondary">({data.queue.length})</span>
				</h2>
				<p class="text-xs text-ds-text-secondary">
					Matching runs every 15 minutes. It puts people on the same date into threes with similar hours
					and time zones; after a day of waiting, or in the 2 days before signup closes, it takes whoever
					is closest, in twos if it must.
				</p>
			</div>
			<Button onclick={runMatching} disabled={matching || data.queue.length < 2}>
				<Shuffle size={14} />
				{matching ? 'Matching…' : 'Run matching now'}
			</Button>
		</div>
		<div class="overflow-x-auto rounded-lg border border-ds-border bg-ds-surface shadow-[var(--color-ds-shadow)]">
			<table class="w-full text-sm">
				<thead>
					<tr
						class="border-b border-ds-border bg-ds-surface2/50 text-left text-[11px] uppercase tracking-wide text-ds-text-secondary"
					>
						<th class="px-3 py-2 font-semibold">Person</th>
						<th class="px-3 py-2 font-semibold">Date</th>
						<th class="px-3 py-2 text-right font-semibold">Tracked</th>
						<th class="px-3 py-2 font-semibold">Waiting since</th>
					</tr>
				</thead>
				<tbody>
					{#if data.queue.length === 0}
						<tr>
							<td colspan="4" class="px-3 py-6 text-center text-sm text-ds-text-secondary">
								Nobody is waiting for a crew.
							</td>
						</tr>
					{/if}
					{#each data.queue as q (q.userId)}
						<tr class="border-b border-ds-border-divider last:border-b-0">
							<td class="px-3 py-2">
								<div class="font-medium text-ds-text">{q.displayName ?? q.email}</div>
								<div class="text-xs text-ds-text-secondary">{q.email} · user #{q.userId}</div>
							</td>
							<td class="px-3 py-2 text-ds-text-secondary">{tierLabels.get(q.tier) ?? q.tier}</td>
							<td class="px-3 py-2 text-right tabular-nums">{hours(q.trackedHours)}h</td>
							<td class="px-3 py-2 text-ds-text-secondary">{dateTime(q.since)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
