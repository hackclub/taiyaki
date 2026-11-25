<script lang="ts">
	import { projectsStore, fetchProjects } from '$lib/store/projectCache';
	import { fetchProjectDetail, submissionStatusMap } from '$lib/store/projectDetailCache';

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

<h1>Projects</h1>

{#if $projectsStore.loading}
	<p>Loading…</p>
{:else if $projectsStore.error}
	<p role="alert">{$projectsStore.error}</p>
{:else}
	{#if $projectsStore.projects.length === 0}
		<p>No projects yet.</p>
	{/if}
	<ul>
		{#each $projectsStore.projects as project (project.projectId)}
			{@const status = $submissionStatusMap[String(project.projectId)]}
			<li>
				<a href="/app/projects/{project.projectId}">{project.projectTitle}</a>
				{#if project.description}
					<p>{project.description}</p>
				{/if}
				<p>
					{#if (project.nowHackatimeProjects?.length ?? 0) === 0}
						Not linked to Hackatime
						{#if !project.permReject}
							(<a href="/app/projects/{project.projectId}/hackatime">link it</a>)
						{/if}
					{:else}
						{project.nowHackatimeHours ?? 0} hrs tracked
					{/if}
					{#if (project.approvedHours ?? 0) > 0}
						· {project.approvedHours} hrs approved
					{/if}
					{#if status}
						· {status}
					{/if}
				</p>
			</li>
		{/each}
	</ul>

	<a href="/app/projects/new">Create project</a>
{/if}
