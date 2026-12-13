<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Trophy, RefreshCw } from 'lucide-svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { Card } from '#lib/components/index.ts';
	import { toast } from '#lib/toastStore.ts';

	type Board = components['schemas']['JamLeaderboard'];
	type Row = components['schemas']['JamLeaderboardRow'];
	type SortKey = 'overall' | 'fun' | 'art' | 'theme' | 'votes';

	// Taiyaki's Jam to Japan results. Ranked by the overall Bayesian average
	// (see docs/game-jam.md); sorting by a category re-sorts by that category's
	// Bayesian score. Players never see these numbers.
	let board = $state<Board | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);
	let sortBy = $state<SortKey>('overall');
	let syncing = $state(false);

	const SORTS: { key: SortKey; label: string }[] = [
		{ key: 'overall', label: 'Overall' },
		{ key: 'fun', label: 'Fun' },
		{ key: 'art', label: 'Art' },
		{ key: 'theme', label: 'Theme' },
		{ key: 'votes', label: 'Votes' },
	];

	const rows = $derived.by(() => {
		const list = [...(board?.rows ?? [])];
		const key = sortBy;
		if (key === 'votes') return list.sort((a, b) => b.votes - a.votes || a.rank - b.rank);
		if (key === 'overall') return list;
		return list.sort((a, b) => b[key].score - a[key].score || a.rank - b.rank);
	});

	async function load() {
		loading = true;
		loadError = null;
		const { data, error } = await api.GET('/api/admin/jam/leaderboard');
		if (error || !data) loadError = 'Failed to load the jam leaderboard';
		else board = data;
		loading = false;
	}

	async function syncAirtable() {
		syncing = true;
		const { data, error } = await api.POST('/api/admin/jam/airtable-sync');
		syncing = false;
		if (error || !data) {
			toast.error('Airtable sync failed');
			return;
		}
		toast.success(`Airtable: ${data.created} created, ${data.updated} updated, ${data.failed} failed`);
	}

	function fmt(n: number | null | undefined) {
		return n === null || n === undefined ? '–' : n.toFixed(2);
	}

	function fmtDate(value: string) {
		return new Date(value).toLocaleString('en-US', {
			timeZone: 'America/New_York',
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	function name(r: Row) {
		return r.displayName ? `${r.displayName} (${r.fullName})` : r.fullName;
	}

	const PHASES: Record<string, string> = {
		before: 'Not started',
		submissions: 'Submissions open',
		voting: 'Voting open',
		closed: 'Voting closed',
	};

	onMount(load);
</script>

<svelte:head>
	<title>Jam · Taiyaki Admin</title>
</svelte:head>

<div class="space-y-4 p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="flex items-center gap-2 text-xl font-bold text-ds-text">
				<Trophy size={20} />
				Jam leaderboard
			</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Taiyaki's Jam to Japan, ranked by Bayesian average of fun, art and theme stars. Voters never see these
				numbers.
			</p>
		</div>
		<div class="flex items-center gap-2">
			<button
				type="button"
				class="flex items-center gap-1 rounded-lg border border-ds-border bg-ds-surface px-3 py-1.5 text-sm text-ds-text hover:border-ds-border-strong"
				onclick={load}
				disabled={loading}
			>
				<RefreshCw size={14} /> Refresh
			</button>
			{#if board?.airtableEnabled}
				<button
					type="button"
					class="rounded-lg border border-ds-border bg-ds-surface px-3 py-1.5 text-sm text-ds-text hover:border-ds-border-strong disabled:opacity-50"
					onclick={syncAirtable}
					disabled={syncing}
				>
					{syncing ? 'Syncing…' : 'Sync to Airtable'}
				</button>
			{/if}
		</div>
	</div>

	{#if loadError}
		<Card class="p-4 text-sm text-ds-red">{loadError}</Card>
	{:else if loading && !board}
		<Card class="p-8 text-center text-sm text-ds-text-secondary">Loading the leaderboard…</Card>
	{:else if board}
		<div class="grid grid-cols-2 gap-3 md:grid-cols-5">
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Phase</p>
				<p class="mt-1 text-lg font-bold text-ds-text">{PHASES[board.phase] ?? board.phase}</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Entries</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{board.rows.length}</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Votes</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{board.totalVotes}</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Voters</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{board.voters}</p>
			</Card>
			<Card class="p-4">
				<p class="text-xs uppercase tracking-wide text-ds-text-secondary">Prior (m / C)</p>
				<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">
					{board.priorWeight} / {fmt(board.globalMean)}
				</p>
			</Card>
		</div>

		<p class="text-xs text-ds-text-secondary">
			Submissions close {fmtDate(board.dates.submissionsClose)} ET · voting ends {fmtDate(board.dates.votingEnd)} ET ·
			Score = (v·R + m·C) / (v + m). Votes from banned or fraud-flagged accounts don't count.
			{#if !board.airtableEnabled}Airtable copy is off (YSWS_JAM_ENTRIES_TABLE_ID isn't set).{/if}
		</p>

		<div class="flex rounded-lg border border-ds-border bg-ds-surface p-0.5 text-sm w-fit">
			{#each SORTS as s (s.key)}
				<button
					type="button"
					class="rounded-md px-3 py-1 {sortBy === s.key
						? 'bg-ds-surface2 font-semibold text-ds-text'
						: 'text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (sortBy = s.key)}>{s.label}</button
				>
			{/each}
		</div>

		{#if rows.length === 0}
			<Card class="p-8 text-center text-sm text-ds-text-secondary">No entries yet.</Card>
		{:else}
			<Card class="overflow-x-auto p-0">
				<table class="w-full text-sm">
					<thead>
						<tr class="border-b border-ds-border text-left text-xs uppercase tracking-wide text-ds-text-secondary">
							<th class="px-3 py-2">#</th>
							<th class="px-3 py-2">Game</th>
							<th class="px-3 py-2">Maker</th>
							<th class="px-3 py-2 text-right">Votes</th>
							<th class="px-3 py-2 text-right">Overall</th>
							<th class="px-3 py-2 text-right">Fun</th>
							<th class="px-3 py-2 text-right">Art</th>
							<th class="px-3 py-2 text-right">Theme</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as r (r.entryId)}
							<tr class="border-b border-ds-border-divider last:border-b-0">
								<td class="px-3 py-2 tabular-nums font-semibold">{r.rank}</td>
								<td class="px-3 py-2">
									<a class="font-medium text-ds-text hover:underline" href={resolve(`projects/${r.projectId}`)}>{r.projectTitle}</a>
									<div class="flex gap-2 text-xs text-ds-text-secondary">
										{#if r.playableUrl}<a class="hover:underline" href={r.playableUrl} target="_blank" rel="noopener noreferrer">play</a>{/if}
										{#if r.repoUrl}<a class="hover:underline" href={r.repoUrl} target="_blank" rel="noopener noreferrer">code</a>{/if}
									</div>
								</td>
								<td class="px-3 py-2">
									<a class="hover:underline" href={resolve(`users?q=${r.userId}`)}>{name(r)}</a>
								</td>
								<td class="px-3 py-2 text-right tabular-nums">{r.votes}</td>
								{#each [r.overall, r.fun, r.art, r.theme] as c, i (i)}
									<td class="px-3 py-2 text-right tabular-nums" title="plain average {fmt(c.average)}">
										<span class="font-semibold">{fmt(c.score)}</span>
										<span class="block text-xs text-ds-text-secondary">avg {fmt(c.average)}</span>
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</Card>
		{/if}
	{/if}
</div>
