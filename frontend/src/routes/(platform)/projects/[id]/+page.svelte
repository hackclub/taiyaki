<script lang="ts">
	import { page } from '$app/state';
	import type { components } from '#lib/api/index.ts';
	import PublicProjectView from '#lib/components/PublicProjectView.svelte';

	type PublicProject = components['schemas']['PublicProjectResponse'];

	// The shareable public page. Signed-in players see the same thing in the
	// dashboard's view-project window (from explore).
	const projectId = $derived(Number(page.params.id));

	let project = $state<PublicProject | null>(null);

	let pageTitle = $derived(project ? `${project.projectTitle} — Taiyaki` : 'Project — Taiyaki');
	let metaDescription = $derived(project?.description ?? '');
	let ogImage = $derived(project?.screenshotUrl ?? '');
</script>

<svelte:head>
	<title>{pageTitle}</title>
	{#if metaDescription}
		<meta name="description" content={metaDescription} />
		<meta property="og:description" content={metaDescription} />
		<meta name="twitter:description" content={metaDescription} />
	{/if}
	{#if project}
		<meta property="og:title" content={project.projectTitle} />
		<meta name="twitter:title" content={project.projectTitle} />
		<meta property="og:type" content="article" />
	{/if}
	{#if ogImage}
		<meta property="og:image" content={ogImage} />
		<meta name="twitter:image" content={ogImage} />
		<meta name="twitter:card" content="summary_large_image" />
	{/if}
</svelte:head>

<div class="tk-paper">
	{#key projectId}
		<PublicProjectView {projectId} onload={(p) => (project = p)} />
	{/key}
</div>
