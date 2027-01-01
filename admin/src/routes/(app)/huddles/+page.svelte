<script lang="ts">
	import { onMount } from 'svelte';
	import { Headphones, X } from 'lucide-svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { Card, TextField } from '#lib/components/index.ts';
	import { toast } from '#lib/toastStore.ts';
	import DailyHeatmap from './DailyHeatmap.svelte';
	import HourHeatmap from './HourHeatmap.svelte';
	import { formatDuration } from './heat.ts';

	type Overview = components['schemas']['HuddleOverviewResponse'];
	type UserStats = components['schemas']['HuddleUserStatsResponse'];
	type Person = {
		slackUserId: string;
		userId: number | null;
		displayName: string | null;
		fullName: string | null;
	};

	const RANGES = [
		{ days: 7, label: '7 days' },
		{ days: 30, label: '30 days' },
		{ days: 0, label: 'All time' },
	];

	let days = $state(0);
	let overview = $state<Overview | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let search = $state('');

	let selectedId = $state<string | null>(null);
	let selected = $state<UserStats | null>(null);
	let selectedLoading = $state(false);

	const leaderboard = $derived.by(() => {
		const rows = overview?.leaderboard ?? [];
		const q = search.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((r) =>
			[r.displayName, r.fullName, r.slackUserId, r.userId?.toString()]
				.filter(Boolean)
				.some((v) => v!.toLowerCase().includes(q)),
		);
	});

	async function loadOverview() {
		loading = true;
		loadError = null;
		const { data, error } = await api.GET('/api/admin/huddles', {
			params: { query: { days } },
		});
		if (error || !data) {
			loadError = 'Failed to load huddle stats';
		} else {
			overview = data;
		}
		loading = false;
	}

	async function loadUser(slackUserId: string) {
		if (selectedId !== slackUserId) selected = null;
		selectedId = slackUserId;
		selectedLoading = true;
		const { data, error } = await api.GET('/api/admin/huddles/users/{slackUserId}', {
			params: { path: { slackUserId }, query: { days } },
		});
		if (selectedId !== slackUserId) return;
		if (error || !data) {
			toast.error('Failed to load huddle stats for that person');
			selected = null;
		} else {
			selected = data;
		}
		selectedLoading = false;
	}

	async function setRange(next: number) {
		if (next === days) return;
		days = next;
		await loadOverview();
		if (selectedId) await loadUser(selectedId);
	}

	function closeUser() {
		selectedId = null;
		selected = null;
	}

	function name(p: Person): string {
		return p.displayName ?? p.fullName ?? p.slackUserId;
	}

	function fmtDateTime(value: string): string {
		return new Date(value).toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	function hours(seconds: number): string {
		return (seconds / 3600).toFixed(seconds >= 36_000 ? 0 : 1);
	}

	onMount(loadOverview);
</script>

<svelte:head>
	<title>Huddles · Taiyaki Admin</title>
</svelte:head>

<div class="space-y-4 p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="flex items-center gap-2 text-xl font-bold text-ds-text">
				<Headphones size={20} />
				Huddles
			</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Time people spend in the Taiyaki huddle, checked once a minute. Players can see the
				leaderboard in Slack with <code>/taiyaki all</code>.
			</p>
		</div>
		<div class="flex rounded-lg border border-ds-border bg-ds-surface p-0.5 text-sm">
			{#each RANGES as r (r.days)}
				<button
					class="rounded-md px-3 py-1 {days === r.days
						? 'bg-ds-surface2 font-semibold text-ds-text'
						: 'text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => setRange(r.days)}
				>
					{r.label}
				</button>
			{/each}
		</div>
	</div>

	{#if overview && !overview.trackingEnabled}
		<Card class="border-amber-500/40 bg-amber-500/5 p-3 text-sm text-ds-text-secondary">
			Tracking is off. Set <code>SLACK_HUDDLE_CHANNEL</code> (and <code>SLACK_BOT_TOKEN</code>) on
			the backend to start recording.
		</Card>
	{/if}

	{#if loadError}
		<Card class="p-4 text-sm text-ds-red">{loadError}</Card>
	{:else if loading && !overview}
		<Card class="p-8 text-center text-sm text-ds-text-secondary">Loading huddle stats…</Card>
	{:else if overview}
		<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Total hours</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">
					{hours(overview.totalSeconds)}
				</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">People</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">
					{overview.participantCount}
				</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Sessions</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{overview.sessionCount}</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">In the huddle now</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{overview.live.length}</p>
			</Card>
		</div>

		{#if overview.live.length > 0}
			<Card class="p-4">
				<h2 class="mb-2 text-sm font-semibold text-ds-text">In the huddle now</h2>
				<div class="flex flex-wrap gap-2">
					{#each overview.live as p (p.slackUserId)}
						<button
							class="flex items-center gap-2 rounded-full border border-ds-border bg-ds-surface2 px-3 py-1 text-sm text-ds-text hover:border-ds-border-strong"
							onclick={() => loadUser(p.slackUserId)}
						>
							<span class="size-2 rounded-full bg-ds-green"></span>
							{name(p)}
							<span class="text-xs text-ds-text-secondary">since {fmtDateTime(p.joinedAt)}</span>
						</button>
					{/each}
				</div>
			</Card>
		{/if}

		{#if selectedId}
			<Card class="space-y-4 p-4">
				<div class="flex items-start justify-between gap-3">
					{#if selected}
						<div>
							<h2 class="text-lg font-semibold text-ds-text">{name(selected)}</h2>
							<p class="text-sm text-ds-text-secondary">
								{#if selected.fullName && selected.displayName}{selected.fullName} ·{/if}
								{#if selected.userId}User #{selected.userId} ·{:else}No Taiyaki account ·{/if}
								{selected.slackUserId}
							</p>
							<p class="mt-1 text-sm text-ds-text">
								<strong>{formatDuration(selected.totalSeconds)}</strong> locked in
								across {selected.sessionCount} sessions
								{#if selected.rank}· rank #{selected.rank}{/if}
							</p>
							<p class="text-sm text-ds-text-secondary">
								{formatDuration(selected.inHuddleSeconds)} in the huddle in total, locked in or not
							</p>
						</div>
					{:else}
						<p class="text-sm text-ds-text-secondary">Loading…</p>
					{/if}
					<button
						class="rounded p-1 text-ds-text-secondary hover:bg-ds-surface2 hover:text-ds-text"
						onclick={closeUser}
						aria-label="Close"
					>
						<X size={16} />
					</button>
				</div>

				{#if selected && !selectedLoading}
					<div class="grid gap-6 lg:grid-cols-2">
						<div>
							<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">
								By day
							</h3>
							<DailyHeatmap days={selected.daily} />
						</div>
						<div>
							<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">
								By hour of the week
							</h3>
							<HourHeatmap grid={selected.hourOfWeek} />
						</div>
					</div>

					{#if selected.recentSessions.length > 0}
						<div>
							<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-ds-text-secondary">
								Recent sessions
							</h3>
							<div class="max-h-64 overflow-y-auto rounded border border-ds-border">
								<table class="w-full text-sm">
									<tbody>
										{#each selected.recentSessions as s, i (i)}
											<tr class="border-b border-ds-border-divider last:border-b-0">
												<td class="px-3 py-1.5">{fmtDateTime(s.joinedAt)}</td>
												<td class="px-3 py-1.5 text-ds-text-secondary">
													{s.live ? 'still here' : `to ${fmtDateTime(s.endedAt)}`}
												</td>
												<td class="px-3 py-1.5 text-right tabular-nums">
													{formatDuration(s.seconds)}
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</div>
					{/if}
				{/if}
			</Card>
		{/if}

		<div class="grid gap-4 xl:grid-cols-2">
			<Card class="p-4">
				<h2 class="mb-3 text-sm font-semibold text-ds-text">Everyone, by day</h2>
				<DailyHeatmap days={overview.daily} />
			</Card>
			<Card class="p-4">
				<h2 class="mb-3 text-sm font-semibold text-ds-text">Busiest hours</h2>
				<HourHeatmap grid={overview.hourOfWeek} />
			</Card>
		</div>

		<div class="flex items-center justify-between gap-3">
			<h2 class="text-sm font-semibold text-ds-text">Leaderboard</h2>
			<TextField class="w-64" placeholder="Filter by name or ID…" bind:value={search} />
		</div>
		<div
			class="overflow-x-auto rounded-lg border border-ds-border bg-ds-surface shadow-[var(--color-ds-shadow)]"
		>
			<table class="w-full text-sm">
				<thead>
					<tr
						class="border-b border-ds-border bg-ds-surface2/50 text-left text-[11px] uppercase tracking-wide text-ds-text-secondary"
					>
						<th class="px-3 py-2 font-semibold">#</th>
						<th class="px-3 py-2 font-semibold">Person</th>
						<th class="px-3 py-2 text-right font-semibold">Time</th>
						<th class="px-3 py-2 text-right font-semibold">Sessions</th>
						<th class="px-3 py-2 font-semibold">Last seen</th>
					</tr>
				</thead>
				<tbody>
					{#if leaderboard.length === 0}
						<tr>
							<td colspan="5" class="px-3 py-8 text-center text-sm text-ds-text-secondary">
								{overview.leaderboard.length === 0
									? 'Nobody has been in the huddle in this window.'
									: 'Nobody matches the filter.'}
							</td>
						</tr>
					{:else}
						{#each leaderboard as row (row.slackUserId)}
							<tr
								class="cursor-pointer border-b border-ds-border-divider last:border-b-0 hover:bg-ds-surface2/50 {selectedId ===
								row.slackUserId
									? 'bg-ds-surface2/70'
									: ''}"
								onclick={() => loadUser(row.slackUserId)}
							>
								<td class="px-3 py-2 tabular-nums text-ds-text-secondary">{row.rank}</td>
								<td class="px-3 py-2">
									<span class="font-medium text-ds-text">{name(row)}</span>
									{#if row.fullName && row.displayName}
										<span class="text-xs text-ds-text-secondary">{row.fullName}</span>
									{/if}
									{#if !row.userId}
										<span class="text-xs text-ds-text-tertiary">· no account</span>
									{/if}
								</td>
								<td class="px-3 py-2 text-right font-medium tabular-nums">
									{formatDuration(row.seconds)}
								</td>
								<td class="px-3 py-2 text-right tabular-nums">{row.sessions}</td>
								<td class="px-3 py-2 text-ds-text-secondary">{fmtDateTime(row.lastSeenAt)}</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
		{#if overview.leaderboard.length === 100}
			<p class="text-xs text-ds-text-tertiary">Showing the top 100.</p>
		{/if}
	{/if}
</div>
