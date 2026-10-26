<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api } from '$lib/api';
	import {
		projectDetailStore,
		fetchProjectDetail,
		preloadEditData,
		invalidateAllProjectCaches,
	} from '$lib/store/projectDetailCache';
	import { fetchProjects, projectsStore } from '$lib/store/projectCache';

	const projectId = $derived(page.params.id!);

	$effect(() => {
		fetchProjectDetail(projectId).catch(() => {
			// Error is already in store
		});
		// The projects list tells us whether this is the user's only project
		// (deep-link entry won't have it cached yet).
		fetchProjects().catch(() => {});
		preloadEditData(projectId);
	});

	// The authed endpoints return 403 if the caller doesn't own this project.
	// Redirect to the public view so a shared link still works.
	$effect(() => {
		if ($projectDetailStore.error === 'forbidden') {
			goto(`/projects/${projectId}`, { replaceState: true });
		}
	});

	let project = $derived($projectDetailStore.project);
	let hackatimeInfo = $derived($projectDetailStore.hackatimeInfo);
	let submission = $derived($projectDetailStore.submission);
	let hasSubmission = $derived(submission !== null);

	// Null until the projects list has loaded, so delete isn't briefly offered.
	let activeProjectCount = $derived(
		$projectsStore.loading && $projectsStore.projects.length === 0
			? null
			: $projectsStore.projects.length,
	);
	// The backend also refuses to delete a user's last project.
	let canDelete = $derived(!hasSubmission && activeProjectCount !== null && activeProjectCount > 1);

	let isPending = $derived(submission?.approvalStatus === 'pending');
	let isApproved = $derived(submission?.approvalStatus === 'approved');
	let isRejected = $derived(submission?.approvalStatus === 'rejected');
	// Reviewer approved but the fraud/hours gate hasn't resolved yet.
	let isVerifyingHours = $derived(submission?.verifyingHours === true);
	let isPermRejected = $derived(project?.permReject === true);
	let needsHackatime = $derived(
		hackatimeInfo !== null && hackatimeInfo.hackatimeProjects.length === 0,
	);

	let statusLabel = $derived(
		isPermRejected
			? 'Permanently rejected'
			: isApproved
				? 'Approved'
				: isRejected
					? 'Rejected'
					: isVerifyingHours
						? 'Verifying hours'
						: 'Under review',
	);

	let currentHours = $derived(hackatimeInfo?.currentHackatimeHours ?? 0);
	// First ship needs ≥3h; a reship of an approved project needs ≥3h beyond
	// that approved submission. Hardware is exempt. Mirrors the backend check
	// in `createSubmission`.
	let isHardware = $derived(project?.projectType === 'hardware');
	let reshipBaseline = $derived(isApproved ? (hackatimeInfo?.lastApprovedHours ?? null) : null);
	let requiredShipHours = $derived((reshipBaseline ?? 0) + 3);
	let canShip = $derived(
		hackatimeInfo !== null && (isHardware || currentHours >= requiredShipHours),
	);
	let shipBlockedReason = $derived(
		reshipBaseline != null
			? `Track ${requiredShipHours.toFixed(1)} hours on this project to re-ship (3 more than your last approved submission's ${reshipBaseline.toFixed(1)}h).`
			: 'You need to track 3 hours on this project before you can ship it.',
	);
	// Approved hours (set by reviewer) when approved, otherwise the submitted hours
	let submittedHours = $derived(
		isApproved
			? (submission?.approvedHours ?? submission?.hackatimeHours ?? null)
			: isPending
				? (submission?.hackatimeHours ?? null)
				: null,
	);
	let hoursLabel = $derived(isApproved ? 'approved' : 'submitted');

	let repoUrl = $derived(submission?.repoUrl ?? project?.repoUrl);
	let demoUrl = $derived(submission?.playableUrl ?? project?.playableUrl);

	let refreshingHours = $state(false);
	let confirmingDelete = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	async function refreshTrackedHours() {
		if (refreshingHours) return;
		refreshingHours = true;
		try {
			await api.POST('/api/hackatime/hours/recalculate');
			invalidateAllProjectCaches();
			// Refetch detail (live hours) and the projects list (DB hours) so the
			// list pages don't lag behind on next visit.
			await Promise.all([fetchProjectDetail(projectId, true), fetchProjects(true)]);
		} catch {
			// Keep showing the existing hours.
		} finally {
			refreshingHours = false;
		}
	}

	async function deleteProject() {
		if (deleting) return;
		deleting = true;
		deleteError = null;
		try {
			const { error } = await api.DELETE('/api/projects/auth/{id}', {
				params: { path: { id: Number(projectId) } },
			});
			if (error) {
				const msg = (error as { message?: unknown })?.message;
				deleteError =
					typeof msg === 'string' && msg.length > 0
						? msg
						: 'Could not delete this project. Please try again.';
				deleting = false;
				return;
			}
			invalidateAllProjectCaches();
			goto('/app/projects');
		} catch {
			deleteError = 'Could not delete this project. Please try again.';
			deleting = false;
		}
	}
</script>

<p><a href="/app/projects">Back to projects</a></p>

{#if $projectDetailStore.loading}
	<p>Loading…</p>
{:else if $projectDetailStore.error}
	<p role="alert">{$projectDetailStore.error}</p>
{:else if project}
	<h1>{project.projectTitle}</h1>

	{#if project.screenshotUrl}
		<img src={project.screenshotUrl} alt={project.projectTitle} />
	{/if}
	{#if project.description}
		<p>{project.description}</p>
	{/if}

	{#if hackatimeInfo}
		{#if needsHackatime}
			<p>Not linked to Hackatime.</p>
		{:else}
			<p>
				Tracked {currentHours} hrs{submittedHours !== null ? ` · ${hoursLabel} ${submittedHours} hrs` : ''}
				<button type="button" onclick={refreshTrackedHours} disabled={refreshingHours}>
					{refreshingHours ? 'Refreshing…' : 'Refresh hours'}
				</button>
			</p>
			<p>Hackatime projects: {hackatimeInfo.hackatimeProjects.join(', ')}</p>
		{/if}
	{/if}

	{#if hasSubmission}
		<h2>Submission</h2>
		<dl>
			<dt>Status</dt>
			<dd>{statusLabel}</dd>
			{#if submission.createdAt}
				<dt>Submitted</dt>
				<dd>{new Date(submission.createdAt).toLocaleDateString()}</dd>
			{/if}
			{#if repoUrl}
				<dt>Code</dt>
				<dd><a href={repoUrl} target="_blank" rel="noopener noreferrer">{repoUrl}</a></dd>
			{/if}
			{#if demoUrl}
				<dt>Demo</dt>
				<dd><a href={demoUrl} target="_blank" rel="noopener noreferrer">{demoUrl}</a></dd>
			{/if}
			{#if submission.hoursJustification}
				<dt>Reviewer feedback</dt>
				<dd>{submission.hoursJustification}</dd>
			{/if}
		</dl>
	{/if}

	{#if needsHackatime}
		<p><a href="/app/projects/{projectId}/hackatime">Link Hackatime projects</a></p>
	{:else if !isPending && !isPermRejected}
		<p><a href="/app/projects/{projectId}/edit">Edit project</a></p>
		{#if canShip}
			<p><a href="/app/projects/{projectId}/ship/presubmit">{hasSubmission ? 'Re-ship' : 'Ship'}</a></p>
		{:else if hackatimeInfo}
			<p>{shipBlockedReason}</p>
		{/if}
	{/if}

	{#if canDelete}
		{#if confirmingDelete}
			<p>Delete this project?</p>
			<button type="button" onclick={deleteProject} disabled={deleting}>
				{deleting ? 'Deleting…' : 'Delete'}
			</button>
			<button type="button" onclick={() => (confirmingDelete = false)} disabled={deleting}>Cancel</button>
			{#if deleteError}
				<p role="alert">{deleteError}</p>
			{/if}
		{:else}
			<button
				type="button"
				onclick={() => {
					deleteError = null;
					confirmingDelete = true;
				}}
			>
				Delete project
			</button>
		{/if}
	{/if}
{/if}
