<script lang="ts">
	import { api, type components } from '#lib/api/index.ts';
	import { invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';
	import { fetchShipCheck, type SortedShipCheck } from '#lib/shipCheck.ts';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';

	type Project = components['schemas']['ProjectResponse'];

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	let project = $state<Project | null>(null);
	let check = $state<SortedShipCheck | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	let agreed = $state(false);
	let note = $state('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let shipped = $state(false);

	$effect(() => {
		const id = projectId;
		loading = true;
		loadError = null;
		Promise.all([
			api.GET('/api/projects/auth/{id}', { params: { path: { id: Number(id) } } }),
			fetchShipCheck(id),
		])
			.then(([projectRes, c]) => {
				if (projectRes.data) project = projectRes.data;
				else loadError = "Couldn't load your project.";
				check = c;
			})
			.catch(() => {
				loadError = "Couldn't load your project.";
			})
			.finally(() => {
				loading = false;
			});
	});

	// Anything the server would refuse, other than a check that couldn't run
	// (submit runs those again itself).
	let problems = $derived(check ? [...check.blockers, ...check.account, ...check.details] : []);
	let hours = $derived(check?.trackedHours ?? project?.nowHackatimeHours ?? null);
	let needsHackatimeLink = $derived(problems.some((i) => i.code === 'no_hackatime'));
	// Hackatime refused the token or didn't answer; submit would fail on the
	// first, so offer a re-link
	let hackatimeTrouble = $derived(check?.unavailable.find((i) => i.code === 'hackatime_unavailable') ?? null);

	let hackatimeLinked = $state(false);
	let wasLinked = false;
	$effect(() => {
		// re-check after a (re-)link goes through; only on the change, see ShipPresubmit
		const now = hackatimeLinked;
		if (now && !wasLinked) fetchShipCheck(projectId).then((c) => (check = c));
		wasLinked = now;
	});

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!agreed || submitting) return;
		submitting = true;
		errorMsg = null;

		const { error } = await api
			.POST('/api/projects/auth/submissions', {
				body: { projectId: Number(projectId), noteForReviewer: note.trim() || undefined },
			})
			.catch(() => ({ error: { message: "Couldn't reach Taiyaki. Check your connection and try again." } }));

		if (!error) {
			invalidateProjectCaches(projectId);
			invalidateCache();
			shipped = true;
		} else {
			const err = error as { error?: string; message?: string } | undefined;
			errorMsg = err?.error ?? err?.message ?? 'Failed to submit project. Please try again.';
		}
		submitting = false;
	}
</script>

{#if shipped}
	<div>
		<h1>Shipped!</h1>
		<p>
			<strong>{project?.projectTitle ?? 'Your project'}</strong> is in the review queue. A reviewer will try it out
			and you'll see their decision on the project page. Approved hours go toward the shop.
		</p>
		<div class="tk-actions">
			<a href={`/app?window=project&project=${projectId}`} class="tk-button tk-button--grass">back to project</a>
		</div>
	</div>
{:else}
	<div>
		<h1>Submit project</h1>

		{#if loading}
			<p class="tk-muted">Loading…</p>
		{:else if loadError || !project}
			<p role="alert">{loadError ?? "Couldn't load your project."}</p>
		{:else}
			<!-- what's going out on the left, agreeing and sending on the right -->
			<div class="columns">
				<div class="main">
					<section class="tk-card summary">
						<h3>{project.projectTitle}</h3>
						<dl>
							<dt>Type</dt>
							<dd>{project.projectType.replaceAll('_', ' ')}</dd>
							{#if hours !== null}
								<dt>Hours</dt>
								<dd>{hours}h tracked</dd>
							{/if}
							{#if project.nowHackatimeProjects?.length}
								<dt>Hackatime</dt>
								<dd>{project.nowHackatimeProjects.join(', ')}</dd>
							{/if}
							{#if project.playableUrl}
								<dt>Demo</dt>
								<dd><a href={project.playableUrl} target="_blank" rel="noopener noreferrer">{project.playableUrl}</a></dd>
							{/if}
							{#if project.repoUrl}
								<dt>Code</dt>
								<dd><a href={project.repoUrl} target="_blank" rel="noopener noreferrer">{project.repoUrl}</a></dd>
							{/if}
							{#if project.readmeUrl}
								<dt>README</dt>
								<dd><a href={project.readmeUrl} target="_blank" rel="noopener noreferrer">{project.readmeUrl}</a></dd>
							{/if}
						</dl>
						<a href={`/app?window=ship&project=${projectId}&step=project`} class="tk-plain">change something</a>
					</section>

					{#if problems.length > 0}
						<div class="tk-card notice" role="alert">
							<h3>This can't be submitted yet</h3>
							<ul>
								{#each problems as issue (issue.code)}
									<li>{issue.message}</li>
								{/each}
							</ul>
							{#if needsHackatimeLink}
								<HackatimeLinkButton label="connect Hackatime" bind:linked={hackatimeLinked} />
							{:else if check?.account.length}
								<a href={`/app?window=ship&project=${projectId}&step=personal`} class="tk-plain">fix your account info</a>
							{:else if check?.details.length}
								<a href={`/app?window=ship&project=${projectId}&step=project`} class="tk-plain">fill in the details</a>
							{/if}
						</div>
					{:else if hackatimeTrouble}
						<div class="tk-card notice">
							<p>{hackatimeTrouble.message}</p>
							<HackatimeLinkButton label="re-link Hackatime" bind:linked={hackatimeLinked} />
						</div>
					{/if}
				</div>

				<div class="side">
					<p class="snapshot">
						This sends a snapshot of the project as it is now. Keep working on it, and re-ship after it's reviewed to
						send updates.
					</p>

					<form onsubmit={handleSubmit}>
					<label>
						Note for reviewers (optional)
						<textarea
							bind:value={note}
							maxlength="1000"
							rows="3"
							placeholder="How to play, what changed since last time, anything to look out for"
						></textarea>
					</label>

						<fieldset>
							<legend>Hackatime integrity agreement</legend>
							<p class="agreement">
								Don't cheat the time tracking system. No bots, no fake key presses, no UI manipulation. If you do,
								you'll be banned from Hackatime and other participating YSWS, events and programs.
							</p>
							<label>
								<input type="checkbox" bind:checked={agreed} />
								I agree to the Hackatime integrity agreement.
							</label>
						</fieldset>

						{#if errorMsg}
							<p role="alert">{errorMsg}</p>
						{/if}

						<div class="tk-actions">
							<a href={`/app?window=ship&project=${projectId}&step=project`} class="tk-button tk-button--ghost">back</a>
							<button type="submit" class="tk-button--grass" disabled={!agreed || submitting || problems.length > 0}>
								{submitting ? 'submitting…' : 'ship it!'}
							</button>
						</div>
					</form>
				</div>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* side by side so the whole step fits on one screen */
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 24px 40px;
		align-items: start;
	}

	@media (max-width: 860px) {
		.columns {
			grid-template-columns: 1fr;
		}
	}

	/* clear of the summary's offset shadow */
	.notice {
		margin-top: 28px;
	}

	.summary h3 {
		margin-bottom: 0.5em;
	}

	.summary dl {
		margin-bottom: 0.6em;
	}

	.snapshot {
		font-style: italic;
		color: var(--ink-soft);
	}

	.side form {
		max-width: none;
	}

	ul {
		margin: 0 0 0.8em;
		padding-left: 1.2em;
	}

	.agreement {
		font-weight: 400;
		margin: 0;
	}
</style>
