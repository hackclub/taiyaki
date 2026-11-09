<script lang="ts">
	import { projectsStore, fetchProjects } from '#lib/store/projectCache.ts';
	import { fetchProjectDetail, submissionStatusMap } from '#lib/store/projectDetailCache.ts';
	import ProjectTile from '#lib/components/ProjectTile.svelte';

	$effect(() => {
		fetchProjects().catch(() => {
			// Error is already in store
		});
	});

	// Fetch each project's submission status once, staggered. updateStore=false
	// keeps these background fetches out of the detail page's global store.
	const prefetched = new Set<number>();
	$effect(() => {
		$projectsStore.projects.forEach((project, index) => {
			if (prefetched.has(project.projectId)) return;
			prefetched.add(project.projectId);
			setTimeout(() => {
				fetchProjectDetail(String(project.projectId), false, false).catch(() => {});
			}, index * 200);
		});
	});
</script>

<h1>Your projects</h1>

{#if $projectsStore.loading}
	<p class="tk-onSky">Loading…</p>
{:else if $projectsStore.error}
	<p class="tk-card" role="alert">{$projectsStore.error}</p>
{:else}
	<div class="tk-grid">
		{#each $projectsStore.projects as project (project.projectId)}
			<ProjectTile {project} status={$submissionStatusMap[String(project.projectId)]} />
		{/each}
		<a href="/app?window=new-project" class="tk-tile tk-tile--new">+ new project</a>
	</div>
{/if}
