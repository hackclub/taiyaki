<script lang="ts">
	import { untrack } from 'svelte';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';

	interface Project {
		name: string;
		total_seconds?: number;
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

	function formatHours(s?: number): string {
		if (!s) return '0h';
		return `${Math.round((s / 3600) * 10) / 10}h`;
	}

	// What was already linked when the list loaded goes on top. Taken once per
	// list, not on every click, so a row doesn't jump away as you tick it.
	let pinned = $state(new Set<string>());
	$effect(() => {
		projects;
		pinned = new Set(untrack(() => selectedNames));
	});

	// Biggest first: those are almost always the ones you mean.
	let sorted = $derived(
		[...projects].sort(
			(a, b) =>
				Number(pinned.has(b.name)) - Number(pinned.has(a.name)) ||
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

	{#if loading}
		<p class="tk-muted">Loading…</p>
	{:else if projects.length === 0}
		<p class="tk-muted">
			No Hackatime projects yet. Code with Hackatime running for a bit, and make sure your Hackatime account is
			connected.
		</p>
		<HackatimeLinkButton label="connect Hackatime" linkedLabel="Hackatime is connected" />
	{:else}
		{#if projects.length > 8}
			<div class="filter-row">
				<input class="filter" type="search" placeholder="find a project" aria-label="Find a Hackatime project" bind:value={filter} />
			</div>
		{/if}

		<ul class="list" style:max-height={maxHeight}>
			{#each visible as project (project.name)}
				<li>
					<label class:on={selectedNames.has(project.name)}>
						<input type="checkbox" checked={selectedNames.has(project.name)} onchange={() => onToggle(project.name)} />
						<span class="name">{project.name}</span>
						<span class="hours">{formatHours(project.total_seconds)}</span>
					</label>
				</li>
			{:else}
				<li class="none tk-muted">Nothing called "{filter.trim()}".</li>
			{/each}
		</ul>
	{/if}

	<p class="foot">
		<span>
			<strong>{formatHours(totalSelectedSeconds)}</strong> across {selectedNames.size}
			project{selectedNames.size === 1 ? '' : 's'}
		</span>
		{#if emptyCount > 0 && !query && !loading}
			<button type="button" class="tk-plain small" onclick={() => (showEmpty = !showEmpty)}>
				{showEmpty ? 'hide' : 'show'} {emptyCount} with no time
			</button>
		{/if}
		{#if onRefresh}
			<button type="button" class="tk-plain small" disabled={refreshing || loading} onclick={onRefresh}>
				{refreshing ? 'refreshing…' : 'refresh'}
			</button>
		{/if}
	</p>
</fieldset>

<style>
	.hackatime {
		gap: 8px;
		min-width: 0;
	}

	.hackatime legend {
		margin-bottom: 4px;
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
		padding: 4px;
		overflow-y: auto;
		overscroll-behavior: contain;
		background: var(--sky-pale);
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
	}

	.list label {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 5px 10px 2px;
		font-weight: 400;
		border-radius: 8px;
		cursor: var(--cursor-hand);
	}

	.list label:hover {
		background: #fff;
	}

	.list label.on {
		background: #fff;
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

	.hours {
		font-style: italic;
		color: var(--ink-soft);
	}

	.none {
		padding: 6px 10px;
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 16px;
		margin: 0;
		font-size: 18px;
	}

	.foot .small {
		font-size: 17px;
	}
</style>
