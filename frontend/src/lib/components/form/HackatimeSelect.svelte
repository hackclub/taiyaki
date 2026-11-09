<script lang="ts">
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
	}

	let {
		projects,
		selectedNames,
		onToggle,
		loading = false,
		onRefresh,
		refreshing = false,
	}: Props = $props();

	function formatHours(seconds?: number): string {
		if (!seconds) return '0.0h';
		const hours = Math.round((seconds / 3600) * 10) / 10;
		return `${hours}h`;
	}

	let totalSelectedSeconds = $derived(
		projects.reduce(
			(sum, p) => (selectedNames.has(p.name) ? sum + (p.total_seconds ?? 0) : sum),
			0,
		),
	);
</script>

<fieldset>
	<legend>Hackatime projects</legend>
	{#if onRefresh}
		<button type="button" disabled={refreshing || loading} onclick={onRefresh}>
			{refreshing ? 'Refreshing…' : 'Refresh list'}
		</button>
	{/if}

	{#if loading}
		<p>Loading…</p>
	{:else if projects.length === 0}
		<p>No Hackatime projects found. Make sure your Hackatime account is linked.</p>
	{:else}
		<ul>
			{#each projects as project (project.name)}
				<li>
					<label>
						<input
							type="checkbox"
							checked={selectedNames.has(project.name)}
							onchange={() => onToggle(project.name)}
						/>
						{project.name} ({formatHours(project.total_seconds)})
					</label>
				</li>
			{/each}
		</ul>
	{/if}

	<p>
		Total: {formatHours(totalSelectedSeconds)} across {selectedNames.size} project{selectedNames.size === 1 ? '' : 's'}
	</p>
</fieldset>
