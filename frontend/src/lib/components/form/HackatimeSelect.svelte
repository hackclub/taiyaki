<script lang="ts">
	import { untrack } from 'svelte';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';

	interface Project {
		name: string;
		total_seconds?: number;
		// ISO 8601 UTC from Hackatime, e.g. 2026-11-09T12:34:56Z
		most_recent_heartbeat?: string | null;
	}

	interface Props {
		projects: Project[];
		selectedNames: Set<string>;
		onToggle: (name: string) => void;
		loading?: boolean;
		onRefresh?: () => void;
		refreshing?: boolean;
		// the list scrolls inside this height instead of stretching the page
		maxHeight?: string;
	}

	let {
		projects,
		selectedNames,
		onToggle,
		loading = false,
		onRefresh,
		refreshing = false,
		maxHeight = '240px',
	}: Props = $props();

	let filter = $state('');
	let showEmpty = $state(false);

	const seconds = (p: Project) => p.total_seconds ?? 0;
	const lastSeen = (p: Project) => {
		const t = p.most_recent_heartbeat ? Date.parse(p.most_recent_heartbeat) : NaN;
		return Number.isNaN(t) ? null : t;
	};

	// 29h 54m, 13m, <1m, 0m
	function duration(s: number): string {
		if (s <= 0) return '0m';
		if (s < 60) return '<1m';
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		return h > 0 ? `${h}h ${m}m` : `${m}m`;
	}

	// just now, 5m ago, 19h ago, 35d ago, 4mo ago, 2y ago
	const now = Date.now();
	function ago(t: number): string {
		const min = Math.max(0, Math.floor((now - t) / 60_000));
		if (min < 1) return 'just now';
		if (min < 60) return `${min}m ago`;
		const h = Math.floor(min / 60);
		if (h < 24) return `${h}h ago`;
		const d = Math.floor(h / 24);
		if (d < 60) return `${d}d ago`;
		if (d < 365) return `${Math.floor(d / 30)}mo ago`;
		return `${Math.floor(d / 365)}y ago`;
	}

	// What was already linked when the list loaded goes on top. Taken once per
	// list, not on every click, so a row doesn't jump away as you tick it.
	let pinned = $state(new Set<string>());
	$effect(() => {
		projects;
		pinned = new Set(untrack(() => selectedNames));
	});

	// Then whatever you worked on most recently, which is almost always the one
	// you mean; hours break ties (and stand in if Hackatime doesn't say when).
	let sorted = $derived(
		[...projects].sort(
			(a, b) =>
				Number(pinned.has(b.name)) - Number(pinned.has(a.name)) ||
				(lastSeen(b) ?? -1) - (lastSeen(a) ?? -1) ||
				seconds(b) - seconds(a) ||
				a.name.localeCompare(b.name),
		),
	);

	// Hours only count from the program's start date, so a project with no time
	// since then adds nothing. Tucked away unless it's picked or searched for.
	let emptyCount = $derived(projects.filter((p) => seconds(p) === 0 && !selectedNames.has(p.name)).length);
	let query = $derived(filter.trim().toLowerCase());
	let visible = $derived(
		sorted.filter((p) =>
			query
				? p.name.toLowerCase().includes(query)
				: showEmpty || seconds(p) > 0 || selectedNames.has(p.name),
		),
	);

	let totalSelectedSeconds = $derived(
		projects.reduce((sum, p) => (selectedNames.has(p.name) ? sum + seconds(p) : sum), 0),
	);
</script>

<fieldset class="hackatime">
	<legend>Hackatime projects</legend>
	<p class="sub">Tick the ones that belong to this project. Their time counts toward it.</p>

	{#if loading}
		<p class="tk-muted">Loading…</p>
	{:else if projects.length === 0}
		<p class="tk-muted">
			No Hackatime projects yet. Code with Hackatime running for a bit, and make sure your Hackatime account is
			connected.
		</p>
		<HackatimeLinkButton label="connect Hackatime" linkedLabel="Hackatime is connected" />
	{:else}
		<p class="total">
			<span><strong>{duration(totalSelectedSeconds)}</strong> counts toward this project</span>
			<span class="tools">
				{#if emptyCount > 0 && !query}
					<button type="button" class="tk-plain" onclick={() => (showEmpty = !showEmpty)}>
						{showEmpty ? 'hide' : 'show'} {emptyCount} with no time
					</button>
				{/if}
				{#if onRefresh}
					<button type="button" class="tk-plain" disabled={refreshing || loading} onclick={onRefresh}>
						{refreshing ? 'refreshing…' : 'refresh'}
					</button>
				{/if}
			</span>
		</p>

		{#if projects.length > 5}
			<div class="filter-row">
				<input class="filter" type="search" placeholder="search your projects" aria-label="Search your Hackatime projects" bind:value={filter} />
			</div>
		{/if}

		<ul class="list" style:max-height={maxHeight}>
			{#each visible as project (project.name)}
				{@const seen = lastSeen(project)}
				<li>
					<label class:on={selectedNames.has(project.name)}>
						<input type="checkbox" checked={selectedNames.has(project.name)} onchange={() => onToggle(project.name)} />
						<span class="name">{project.name}</span>
						<span class="meta">{seen !== null ? `${ago(seen)} · ` : ''}{duration(seconds(project))}</span>
					</label>
				</li>
			{:else}
				<li class="none tk-muted">Nothing called "{filter.trim()}".</li>
			{/each}
		</ul>
	{/if}
</fieldset>

<style>
	.hackatime {
		gap: 6px;
		min-width: 0;
	}

	.hackatime legend {
		margin-bottom: 0;
	}

	.sub {
		margin: 0;
		font-size: 17px;
		font-style: italic;
		color: var(--ink-soft);
	}

	/* on a short laptop screen the list needs the room more */
	@media (max-height: 760px) {
		.sub {
			display: none;
		}
	}

	.total {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 2px 16px;
		margin: 2px 0 0;
		font-size: 19px;
	}

	.tools {
		display: flex;
		gap: 14px;
	}

	/* the window's light tan is too faint for small links */
	.tools :global(button.tk-plain) {
		font-size: 17px;
		color: var(--ink-soft);
	}

	/* small, so it doesn't outweigh the list it filters (extra classes to beat
	   the theme's big-field rule) */
	.hackatime .filter-row input.filter {
		margin: 0;
		padding: 7px 14px 4px;
		font-size: 18px;
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0 4px 0 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.list label {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 12px 3px;
		font-weight: 400;
		background: var(--sky-pale);
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		cursor: var(--cursor-hand);
	}

	.list label:hover {
		background: #fff;
	}

	/* ticked rows go grass green; the text stays dark ink, since the grass
	   greens are too close together to read on each other */
	.list label.on {
		background: var(--grass-bg);
		color: var(--ink);
		font-weight: 700;
	}

	.list input[type='checkbox'] {
		margin: 0 0 3px;
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		flex: none;
		font-size: 17px;
		font-style: italic;
		color: var(--ink-soft);
		white-space: nowrap;
	}

	.on .meta {
		color: inherit;
		font-weight: 400;
	}

	.none {
		padding: 6px 10px;
	}
</style>
