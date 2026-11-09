<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { hasRole } from '#lib/roles.ts';

	import DevlogTimeline from '#lib/components/devlogs/DevlogTimeline.svelte';

	type PublicProject = components['schemas']['PublicProjectResponse'];
	type Devlog = components['schemas']['DevlogResponse'];

	const projectId = $derived(page.params.id!);

	let project = $state<PublicProject | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let canReview = $state(false);
	let devlogs = $state<Devlog[] | null>(null);

	onMount(() => {
		// Best-effort: reviewers/admins get a link into the review tool. A 401
		// for logged-out viewers is expected on this public page.
		api
			.GET('/api/user/auth/me')
			.then(({ data }) => {
				canReview = hasRole(data?.roles as string[] | undefined, 'reviewer', 'admin');
			})
			.catch(() => {});
	});

	$effect(() => {
		const id = Number(projectId);
		if (!Number.isFinite(id) || id <= 0) {
			loading = false;
			error = 'Project not found';
			return;
		}
		loading = true;
		error = null;
		project = null;
		devlogs = null;
		// Same visibility rule as the project itself, so a 404 here just means no timeline.
		api
			.GET('/api/projects/{projectId}/devlogs', { params: { path: { projectId: id } } })
			.then(({ data }) => {
				devlogs = data ?? null;
			})
			.catch(() => {});
		api
			.GET('/api/projects/{id}', { params: { path: { id } } })
			.then((res) => {
				if (!res.data) {
					error = res.response?.status === 404 ? 'Project not found' : 'Failed to load project';
					return;
				}
				project = res.data;
			})
			.catch(() => {
				error = 'Failed to load project';
			})
			.finally(() => {
				loading = false;
			});
	});

	const PROJECT_TYPE_LABELS: Record<string, string> = {
		windows_playable: 'Windows app',
		mac_playable: 'Mac app',
		linux_playable: 'Linux app',
		web_playable: 'Web app',
		cross_platform_playable: 'Cross-platform',
		hardware: 'Hardware',
		mobile_app: 'Mobile app',
	};

	function formatType(type: string | undefined): string {
		if (!type) return '';
		return PROJECT_TYPE_LABELS[type] ?? type.replace(/_/g, ' ');
	}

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
	{#if loading}
		<p>Loading…</p>
	{:else if error || !project}
		<p role="alert">{error ?? 'Project not found'}</p>
	{:else}
		<h1>{project.projectTitle}</h1>

		{#if project.screenshotUrl}
			<img src={project.screenshotUrl} alt={project.projectTitle} />
		{/if}

		<dl>
			{#if project.projectType}
				<dt>Type</dt>
				<dd>{formatType(project.projectType)}</dd>
			{/if}
			{#if project.user.displayName}
				<dt>By</dt>
				<dd>{project.user.displayName}</dd>
			{/if}
		</dl>

		{#if project.description}
			<p>{project.description}</p>
		{/if}

		{#if project.playableUrl || project.repoUrl || project.readmeUrl || project.journalUrl}
			<ul>
				{#if project.playableUrl}
					<li><a href={project.playableUrl} target="_blank" rel="noopener noreferrer">Demo</a></li>
				{/if}
				{#if project.repoUrl}
					<li><a href={project.repoUrl} target="_blank" rel="noopener noreferrer">Code</a></li>
				{/if}
				{#if project.readmeUrl}
					<li><a href={project.readmeUrl} target="_blank" rel="noopener noreferrer">README</a></li>
				{/if}
				{#if project.journalUrl}
					<li><a href={project.journalUrl} target="_blank" rel="noopener noreferrer">Journal</a></li>
				{/if}
			</ul>
		{/if}

		{#if canReview}
			<p><a href="/admin/review/{project.projectId}">Open in review</a></p>
		{/if}

		{#if devlogs && devlogs.length > 0}
			<h2 style:margin-top="32px">Devlogs</h2>
			<DevlogTimeline {devlogs} />
		{/if}
	{/if}
</div>
