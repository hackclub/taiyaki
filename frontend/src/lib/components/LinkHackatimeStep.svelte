<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import { HackatimeSelect } from '$lib/components/form';
	import { invalidateProjectCaches } from '$lib/store/projectDetailCache';

	// Onboarding step shown right after a project is created: link it to the
	// Hackatime project(s) that track its time. Skippable — brand-new Hackatime
	// users have no projects until their editor sends its first heartbeat, and
	// the dashboard keeps nudging them until the project is linked.

	interface HackatimeProject {
		name: string;
		total_seconds?: number;
	}

	interface Props {
		projectId: number;
		onDone: () => void;
	}

	let { projectId, onDone }: Props = $props();

	let projects = $state<HackatimeProject[]>([]);
	let loading = $state(true);
	let refreshing = $state(false);
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let selectedNames = $state<Set<string>>(new Set());

	async function loadProjects() {
		const { data } = await api.GET('/api/hackatime/projects/unlinked');
		const d = data as unknown;
		const list = Array.isArray(d)
			? d
			: Array.isArray((d as { projects?: unknown })?.projects)
				? (d as { projects: unknown[] }).projects
				: [];
		projects = (list as HackatimeProject[]).filter((p) => typeof p?.name === 'string');
		// Drop selections that no longer exist after a refresh.
		const names = new Set(projects.map((p) => p.name));
		selectedNames = new Set([...selectedNames].filter((n) => names.has(n)));
	}

	onMount(() => {
		loadProjects()
			.catch(() => {})
			.finally(() => (loading = false));
	});

	async function refresh() {
		if (refreshing || loading) return;
		refreshing = true;
		try {
			await loadProjects();
		} catch {
			// Keep the existing list.
		} finally {
			refreshing = false;
		}
	}

	function toggle(name: string) {
		const next = new Set(selectedNames);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		selectedNames = next;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (selectedNames.size === 0) return;

		submitting = true;
		errorMsg = null;

		const { data, error } = await api.PUT('/api/projects/auth/{id}/hackatime-projects', {
			params: { path: { id: projectId } },
			body: { projectNames: Array.from(selectedNames) },
		});

		if (data) {
			invalidateProjectCaches(String(projectId));
			onDone();
		} else {
			const err = error as { message?: string; error?: string } | undefined;
			errorMsg = err?.message ?? err?.error ?? 'Failed to link Hackatime projects. Please try again.';
			submitting = false;
		}
	}
</script>

<h2>Link your Hackatime project</h2>
<p>
	Pick the Hackatime project(s) where you work on this project. Only linked time counts toward your
	hours, so you can't ship until it's linked.
</p>

<form onsubmit={handleSubmit}>
	<HackatimeSelect
		{projects}
		{selectedNames}
		onToggle={toggle}
		{loading}
		onRefresh={refresh}
		{refreshing}
	/>

	{#if !loading && projects.length === 0}
		<p>
			Your Hackatime account doesn't have any projects yet. Open your editor and code on this project
			for a minute with Hackatime installed, then refresh the list. You can also skip this and link
			it later from your project page.
		</p>
	{/if}

	{#if errorMsg}
		<p role="alert">{errorMsg}</p>
	{/if}

	<button type="submit" disabled={submitting || loading || selectedNames.size === 0}>
		{submitting ? 'Linking…' : 'Link and continue'}
	</button>
	<button type="button" onclick={onDone} disabled={submitting}>Skip for now</button>
</form>
