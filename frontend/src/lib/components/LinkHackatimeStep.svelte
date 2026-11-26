<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { HackatimeSelect } from '#lib/components/form/index.ts';
	import { invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';

	// The last onboarding step, right after the project is created: link it to
	// the Hackatime project(s) that track its time. Skippable, since a brand-new
	// Hackatime account has no projects until the editor sends its first
	// heartbeat. The dashboard keeps nudging until the project is linked.

	interface HackatimeProject {
		name: string;
		total_seconds?: number;
		most_recent_heartbeat?: string | null;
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
	// Nothing is ticked to start with: guessing wrong would count someone
	// else's time (or an old project's) toward this one.
	let selectedNames = $state<Set<string>>(new Set());

	async function loadProjects() {
		const { data } = await api.GET('/api/hackatime/projects/unlinked');
		// The response is untyped: either the list or { projects: [...] }.
		const d = data as unknown;
		const list = Array.isArray(d)
			? d
			: Array.isArray((d as { projects?: unknown })?.projects)
				? (d as { projects: unknown[] }).projects
				: [];
		projects = (list as HackatimeProject[]).filter((p) => typeof p?.name === 'string');
		// drop ticks for anything that's gone after a refresh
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
			// keep the list we have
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
			invalidateCache();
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
	Pick where you've been coding this. Only linked time counts toward your hours, and you can't ship
	until it's linked.
</p>

<form onsubmit={handleSubmit}>
	<HackatimeSelect {projects} {selectedNames} onToggle={toggle} {loading} onRefresh={refresh} {refreshing} />

	<!-- HackatimeSelect only offers refresh once there's a list; a new
	     Hackatime user needs it most, right after their first heartbeat -->
	{#if !loading && projects.length === 0}
		<button type="button" class="tk-plain check" onclick={refresh} disabled={refreshing}>
			{refreshing ? 'checking…' : 'check again'}
		</button>
	{/if}

	{#if errorMsg}
		<p role="alert">{errorMsg}</p>
	{/if}

	<div class="tk-actions">
		<button type="submit" disabled={submitting || loading || selectedNames.size === 0}>
			{submitting ? 'linking…' : 'link it!'}
		</button>
		<button type="button" class="tk-button--ghost" onclick={onDone} disabled={submitting}>skip for now</button>
	</div>
	<p class="tk-muted later">Not coding yet? Skip it and link it later from your project.</p>
</form>

<style>
	/* like HackatimeSelect's refresh: the window's light tan is too faint for
	   small links (:global(.tk) to beat the theme's .tk .tk-plain) */
	:global(.tk) .check {
		align-self: flex-start;
		font-size: 18px;
		color: var(--ink-soft);
	}

	.later {
		margin: 4px 0 0;
		font-size: 17px;
	}
</style>
