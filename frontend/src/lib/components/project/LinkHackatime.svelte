<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import { HackatimeSelect } from '#lib/components/form/index.ts';
	import { editDataStore, fetchEditData, invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	$effect(() => {
		fetchEditData(projectId).catch(() => {
			// Error is already in store
		});
	});

	let hackatimeLoading = $derived($editDataStore.hackatimeLoading);
	let errorMsg = $state<string | null>(null);
	let submitting = $state(false);
	let refreshing = $state(false);
	let selectedHackatimeNames = $state<Set<string>>(new Set());

	$effect(() => {
		selectedHackatimeNames = new Set($editDataStore.linkedHackatimeProjects ?? []);
	});

	async function refreshHackatimeProjects() {
		if (refreshing || hackatimeLoading) return;
		refreshing = true;
		try {
			await fetchEditData(projectId, true);
		} catch {
			// Error is already surfaced in the store; keep the existing list visible.
		} finally {
			refreshing = false;
		}
	}

	function toggleHackatimeProject(name: string) {
		const next = new Set(selectedHackatimeNames);
		if (next.has(name)) {
			next.delete(name);
		} else {
			next.add(name);
		}
		selectedHackatimeNames = next;
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (selectedHackatimeNames.size === 0) {
			errorMsg = 'Pick at least one Hackatime project to link.';
			return;
		}

		submitting = true;
		errorMsg = null;

		const { data, error } = await api.PUT('/api/projects/auth/{id}/hackatime-projects', {
			params: { path: { id: Number(projectId) } },
			body: { projectNames: Array.from(selectedHackatimeNames) },
		});

		if (data) {
			invalidateProjectCaches(projectId);
			invalidateCache();
			goto(`/app?window=project&project=${projectId}`);
		} else {
			const err = error as any;
			errorMsg = err?.message ?? err?.error ?? 'Failed to link Hackatime projects. Please try again.';
		}

		submitting = false;
	}
</script>

<div>
	<a href="/app?window=project&project={projectId}" class="tk-back">← back to project</a>

	<h1>Link Hackatime</h1>
	<p>Pick the Hackatime projects that track time for this project.</p>

	{#if $editDataStore.loading}
		<p>Loading…</p>
	{:else}
		<form onsubmit={handleSubmit}>
			<HackatimeSelect
				projects={$editDataStore.allHackatimeProjects}
				selectedNames={selectedHackatimeNames}
				onToggle={toggleHackatimeProject}
				loading={hackatimeLoading}
				onRefresh={refreshHackatimeProjects}
				{refreshing}
			/>

			{#if errorMsg}
				<p role="alert">{errorMsg}</p>
			{/if}
			<button type="submit" disabled={submitting || hackatimeLoading || selectedHackatimeNames.size === 0}>
				{submitting ? 'Linking…' : 'Link Hackatime'}
			</button>
		</form>
	{/if}
</div>
