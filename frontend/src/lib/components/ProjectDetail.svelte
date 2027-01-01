<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api/index.ts';
	import {
		projectDetailStore,
		fetchProjectDetail,
		preloadEditData,
		invalidateAllProjectCaches,
	} from '#lib/store/projectDetailCache.ts';
	import { fetchProjects, projectsStore } from '#lib/store/projectCache.ts';
	import DevlogComposer from '#lib/components/devlogs/DevlogComposer.svelte';
	import DevlogTimeline from '#lib/components/devlogs/DevlogTimeline.svelte';
	import Markdown from '#lib/components/announcements/Markdown.svelte';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import type { components } from '#lib/api/index.ts';

	type Devlog = components['schemas']['DevlogResponse'];

	// Shown in the dashboard's project window; /app/projects/[id] redirects there.
	let { projectId }: { projectId: string } = $props();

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
			goto(`/projects/${projectId}`, { replace: true });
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

	// Before a Hackatime project is linked nothing counts, so the project window
	// leads with that. Whether the account itself is connected decides the ask:
	// connect (or re-link an expired token) first, then pick a project.
	let hackatimeAccount = $state<'loading' | 'connected' | 'unlinked' | 'expired'>('loading');
	$effect(() => {
		if (!needsHackatime) return;
		api
			.GET('/api/hackatime/account')
			.then(({ data }) => {
				hackatimeAccount = !data?.hasHackatimeAccount ? 'unlinked' : data.tokenValid ? 'connected' : 'expired';
			})
			.catch(() => {
				// can't tell; offer the project picker, which says if the account's missing
				hackatimeAccount = 'connected';
			});
	});
	// HackatimeLinkButton polls after the OAuth popup and flips this once linked
	let accountJustLinked = $state(false);
	$effect(() => {
		if (accountJustLinked) hackatimeAccount = 'connected';
	});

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

	let devlogs = $state<Devlog[] | null>(null);
	let devlogsError = $state<string | null>(null);
	let deletingDevlogId = $state<number | null>(null);

	$effect(() => {
		const id = Number(projectId);
		devlogs = null;
		devlogsError = null;
		api
			.GET('/api/projects/auth/{projectId}/devlogs', { params: { path: { projectId: id } } })
			.then(({ data }) => {
				if (data) devlogs = data;
				else devlogsError = "Couldn't load devlogs.";
			})
			.catch(() => {
				devlogsError = "Couldn't load devlogs.";
			});
	});

	async function deleteDevlog(devlog: Devlog) {
		if (deletingDevlogId !== null || !confirm('Delete this devlog?')) return;
		deletingDevlogId = devlog.devlogId;
		const { error } = await api
			.DELETE('/api/projects/auth/{projectId}/devlogs/{devlogId}', {
				params: { path: { projectId: devlog.projectId, devlogId: devlog.devlogId } },
			})
			.catch(() => ({ error: true }));
		if (error) alert("Couldn't delete that devlog. Please try again.");
		else devlogs = (devlogs ?? []).filter((d) => d.devlogId !== devlog.devlogId);
		deletingDevlogId = null;
	}

	let refreshingHours = $state(false);
	let confirmingDelete = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);
	let copiedPublicLink = $state(false);
	let copyPublicLinkTimer: ReturnType<typeof setTimeout> | null = null;
	let publicProjectUrl = $derived(`${page.url.origin}/projects/${projectId}`);

	async function copyPublicLink() {
		try {
			await navigator.clipboard.writeText(publicProjectUrl);
			copiedPublicLink = true;
			if (copyPublicLinkTimer) clearTimeout(copyPublicLinkTimer);
			copyPublicLinkTimer = setTimeout(() => (copiedPublicLink = false), 2000);
		} catch {
			copiedPublicLink = false;
		}
	}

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
			goto('/app?window=projects');
		} catch {
			deleteError = 'Could not delete this project. Please try again.';
			deleting = false;
		}
	}
</script>

<a href="/app?window=projects" class="tk-back">← all projects</a>

{#if $projectDetailStore.loading}
	<p class="tk-onSky">Loading…</p>
{:else if $projectDetailStore.error}
	<p class="tk-card" role="alert">{$projectDetailStore.error}</p>
{:else if project}
	<!-- a tight gap under the title so the boxes sit close to it -->
	<h1 style:margin-bottom="0.2em">{project.projectTitle}</h1>

	<div class="tk-split">
		<div class="tk-stack">
			{#if project.screenshotUrl || project.description}
				<section class="tk-paper about">
					{#if project.screenshotUrl}
						<img src={project.screenshotUrl} alt={project.projectTitle} class="cover" />
					{/if}
					{#if project.description}
						<div style:margin-top={project.screenshotUrl ? '20px' : undefined}>
							<Markdown source={project.description} devlog />
						</div>
					{/if}
				</section>
			{/if}

			<section class="tk-paper">
				<h2>Devlogs</h2>
				{#if !isPermRejected}
					<DevlogComposer projectId={Number(projectId)} onposted={(d) => (devlogs = [d, ...(devlogs ?? [])])} />
				{/if}
				{#if devlogsError}
					<p role="alert">{devlogsError}</p>
				{:else if devlogs === null}
					<p class="tk-muted">Loading…</p>
				{:else if devlogs.length === 0}
					<p class="tk-muted">No devlogs yet. Post one whenever you make progress!</p>
				{:else}
					<DevlogTimeline {devlogs} ondelete={deleteDevlog} deletingId={deletingDevlogId} />
				{/if}
			</section>
		</div>

		<aside class="tk-stack">
			{#if needsHackatime && !isPermRejected}
				<section class="tk-card tk-card--grass flash" role="status">
					<h3>Link Hackatime</h3>
					{#if hackatimeAccount === 'loading'}
						<p class="tk-muted">Checking your Hackatime…</p>
					{:else if hackatimeAccount === 'connected'}
						<p>
							Hours only count once this is linked to a Hackatime project.
							{isHardware ? 'Shipping needs one linked, even for hardware.' : 'You need 3 hours on it to ship.'}
						</p>
						<a href="/app?window=hackatime&project={projectId}" class="tk-button tk-button--grass">link a project</a>
					{:else}
						<p>
							{hackatimeAccount === 'expired'
								? 'Your Hackatime connection expired. Re-link it so your hours keep counting.'
								: 'Connect your Hackatime account first. That\'s where your hours come from.'}
						</p>
						<span class="connect">
							<HackatimeLinkButton
								label={hackatimeAccount === 'expired' ? 're-link Hackatime' : 'connect Hackatime'}
								bind:linked={accountJustLinked}
							/>
						</span>
					{/if}
				</section>
			{/if}

			<section class="tk-card">
				<h3>Hours</h3>
				{#if !hackatimeInfo}
					<p class="tk-muted">Loading…</p>
				{:else if needsHackatime}
					<p class="tk-muted">No hours yet: nothing's linked.</p>
				{:else}
					<p class="big">{currentHours}h <span class="tk-muted">tracked</span></p>
					{#if submittedHours !== null}
						<p>{submittedHours}h <span class="tk-muted">{hoursLabel}</span></p>
					{/if}
					<p class="tk-row">
						{#each hackatimeInfo.hackatimeProjects as name (name)}
							<span class="tk-tag">{name}</span>
						{/each}
					</p>
					<button type="button" class="tk-button--ghost" onclick={refreshTrackedHours} disabled={refreshingHours}>
						{refreshingHours ? 'refreshing…' : 'refresh hours'}
					</button>
				{/if}
			</section>

			{#if hasSubmission}
				<section class="tk-card tk-card--grass">
					<h3>
						Submission
						<span
							class="tk-tag"
							class:tk-tag--grass={isApproved}
							class:tk-tag--warn={isPending || isVerifyingHours}
							class:tk-tag--danger={isRejected || isPermRejected}
						>
							{statusLabel}
						</span>
					</h3>
					<dl>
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
							<dt>Feedback</dt>
							<dd>{submission.hoursJustification}</dd>
						{/if}
					</dl>
				</section>
			{/if}

			{#if hasSubmission}
				<section class="tk-card">
					<h3>Public link</h3>
					<p class="tk-muted">Share this page with anyone.</p>
					<div class="share-row">
						<input
							readonly
							value={publicProjectUrl}
							aria-label="Public project link"
							onfocus={(e) => e.currentTarget.select()}
						/>
						<button type="button" class="tk-button--ghost" onclick={copyPublicLink}>
							{copiedPublicLink ? 'copied!' : 'copy'}
						</button>
					</div>
					<a href={publicProjectUrl} target="_blank" rel="noopener noreferrer" class="view-link">view public page</a>
				</section>
			{/if}

			{#if !needsHackatime && !isPending && !isPermRejected}
				<section class="tk-card">
					<h3>Ready to ship?</h3>
					{#if canShip}
						<p>Shipping sends your project to a reviewer, and approved hours go toward the shop.</p>
					{:else if hackatimeInfo}
						<p class="tk-muted">{shipBlockedReason}</p>
					{/if}
					<div class="tk-actions">
						{#if canShip}
							<a href="/app?window=ship&project={projectId}&step=presubmit" class="tk-button tk-button--grass">
								{hasSubmission ? 're-ship it!' : 'ship it!'}
							</a>
						{/if}
						<a href="/app?window=edit&project={projectId}" class="tk-button tk-button--ghost">edit</a>
					</div>
				</section>
			{/if}

			<!-- edit is always here (even before Hackatime is linked); delete sits
			     to its right when the project can be deleted -->
			<div class="manage">
				{#if canDelete && confirmingDelete}
						<p class="tk-onSky">Delete this project? This can't be undone.</p>
						<div class="tk-actions">
							<button type="button" class="tk-button--danger" onclick={deleteProject} disabled={deleting}>
								{deleting ? 'deleting…' : 'delete'}
							</button>
							<button
								type="button"
								class="tk-button--ghost"
								onclick={() => (confirmingDelete = false)}
								disabled={deleting}
							>
								cancel
							</button>
						</div>
						{#if deleteError}
							<p class="tk-card" role="alert">{deleteError}</p>
						{/if}
				{:else}
					<div class="manage-row">
						<a href="/app?window=edit&project={projectId}" class="tk-plain manage-link">edit project</a>
						{#if canDelete}
							<button
								type="button"
								class="tk-plain manage-link"
								onclick={() => {
									deleteError = null;
									confirmingDelete = true;
								}}
							>
								delete project
							</button>
						{/if}
					</div>
				{/if}
			</div>
		</aside>
	</div>
{/if}

<style>
	.cover {
		display: block;
		width: 100%;
	}

	/* a smaller box with even top and bottom space, so the description sits in
	   the middle of it */
	.about {
		padding-top: 20px;
		padding-bottom: 18px;
	}

	.share-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.share-row input {
		flex: 1;
		min-width: 0;
		margin: 0;
	}

	.share-row button {
		flex: none;
		margin: 0;
	}

	.view-link {
		display: inline-block;
		margin-top: 8px;
		font-size: 18px;
		font-style: italic;
	}

	/* under the box above it, a little closer than the column's 40px gap */
	.manage {
		margin-top: -14px;
	}

	.manage-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px 24px;
	}

	/* small, plain words: no underline and no hover glow */
	.manage-link,
	.manage-link:hover {
		color: var(--ink);
		font-size: 18px;
		font-style: italic;
		text-decoration: none;
		filter: none;
	}

	/* pops in with a little bounce, then the button nudges twice, so it reads
	   as the next thing to do */
	.flash {
		animation: flash-in 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
	}

	.flash :global(.tk-button) {
		margin-left: 0;
		animation: nudge 1.4s ease-in-out 600ms 2;
	}

	/* the link button is a plain text button; give it the grass button's weight */
	.connect :global(button) {
		font-size: 24px;
		font-style: italic;
	}

	@keyframes flash-in {
		from {
			opacity: 0;
			transform: translateY(10px) scale(0.96);
		}
	}

	@keyframes nudge {
		0%,
		100% {
			transform: none;
		}
		30% {
			transform: translate(2px, -3px) rotate(-1.5deg);
		}
		60% {
			transform: translate(-1px, 1px) rotate(1deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.flash,
		.flash :global(.tk-button) {
			animation: none;
		}
	}

	.big {
		font-size: 40px;
		font-weight: 700;
		line-height: 1;
		color: var(--sky-deep);
	}
</style>
