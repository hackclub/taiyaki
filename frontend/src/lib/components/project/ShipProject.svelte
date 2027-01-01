<script lang="ts">
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import FileUpload from '#lib/components/form/FileUpload.svelte';
	import HackatimeSelect from '#lib/components/form/HackatimeSelect.svelte';
	import UrlField, { type UrlStatus } from '#lib/components/form/UrlField.svelte';
	import { readmeFromRepo } from '#lib/urlCheck.ts';
	import { invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';

	type ProjectType = components['schemas']['CreateProjectDto']['projectType'];

	const projectTypes: { label: string; value: ProjectType }[] = [
		{ label: 'Windows Playable', value: 'windows_playable' },
		{ label: 'Mac Playable', value: 'mac_playable' },
		{ label: 'Linux Playable', value: 'linux_playable' },
		{ label: 'Web Playable', value: 'web_playable' },
		{ label: 'Cross-Platform Playable', value: 'cross_platform_playable' },
		{ label: 'Hardware', value: 'hardware' },
		{ label: 'Mobile App', value: 'mobile_app' },
	];

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	let loading = $state(true);
	let title = $state('');
	let projectType = $state<ProjectType>('web_playable');
	let description = $state('');
	let demoUrl = $state('');
	let codeUrl = $state('');
	let readmeUrl = $state('');
	let journalUrl = $state('');
	let mediaUrl = $state<string | null>(null);
	let mediaPreview = $state<string | null>(null);
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);

	let isHardware = $derived(projectType === 'hardware');

	let allHackatimeProjects = $state<components['schemas']['HackatimeProjectResponse'][]>([]);
	let selectedHackatimeNames = $state<Set<string>>(new Set());

	let hasPriorYswsSubmission = $state(false);
	let priorYswsNames = $state<string[]>([]);
	let hasApprovedSubmission = $state(false);

	// ---- links ----
	let demoStatus = $state<UrlStatus>('idle');
	let codeStatus = $state<UrlStatus>('idle');
	let readmeStatus = $state<UrlStatus>('idle');
	let journalStatus = $state<UrlStatus>('idle');
	let statuses = $derived(isHardware ? [demoStatus, codeStatus, readmeStatus, journalStatus] : [demoStatus, codeStatus, readmeStatus]);

	// Typos (no https://, not a link) always have to be fixed. A link that
	// didn't load for us can be skipped: reviewers open every link by hand, and
	// plenty of fine sites block bots.
	let skipLinkCheck = $state(false);
	let hasTypos = $derived(statuses.includes('invalid'));
	let unreachable = $derived(statuses.filter((s) => s === 'unreachable').length);
	let checkingLinks = $derived(!skipLinkCheck && statuses.some((s) => s === 'pending' || s === 'checking'));
	let linksBlock = $derived(hasTypos || checkingLinks || (unreachable > 0 && !skipLinkCheck));

	// The README follows the repo link until the student types in it themselves.
	let readmeAutofilled = $state(false);
	$effect(() => {
		const guess = readmeFromRepo(codeUrl);
		untrack(() => {
			if (guess && (readmeAutofilled || !readmeUrl.trim())) {
				readmeUrl = guess;
				readmeAutofilled = true;
			}
		});
	});

	let missingFields = $state<Set<string>>(new Set());

	function formatYswsList(names: string[]): string {
		if (names.length <= 1) return names[0] ?? '';
		if (names.length === 2) return `${names[0]} and ${names[1]}`;
		return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
	}

	function apiErrorMessage(err: unknown, fallback: string): string {
		const e = err as { message?: string; error?: string } | undefined;
		return e?.message ?? e?.error ?? fallback;
	}

	async function fetchProject(id: string) {
		loading = true;
		errorMsg = null;

		const [projectRes, allHackatimeRes, linkedHackatimeRes] = await Promise.all([
			api.GET('/api/projects/auth/{id}', { params: { path: { id: Number(id) } } }),
			api.GET('/api/hackatime/projects/all'),
			api.GET('/api/projects/auth/{id}/hackatime-projects', { params: { path: { id: Number(id) } } }),
		]);

		if (projectRes.data) {
			const p = projectRes.data;
			title = p.projectTitle ?? '';
			projectType = (p.projectType as ProjectType) ?? 'web_playable';
			description = p.description ?? '';
			demoUrl = p.playableUrl ?? '';
			codeUrl = p.repoUrl ?? '';
			readmeUrl = p.readmeUrl ?? '';
			readmeAutofilled = !!readmeUrl && readmeUrl === readmeFromRepo(codeUrl);
			mediaUrl = p.screenshotUrl ?? null;
			mediaPreview = p.screenshotUrl ?? null;
			journalUrl = p.journalUrl ?? '';
		} else {
			errorMsg = 'Failed to load project';
		}

		if (allHackatimeRes.data) allHackatimeProjects = allHackatimeRes.data.projects;
		if (linkedHackatimeRes.data) selectedHackatimeNames = new Set(linkedHackatimeRes.data.hackatimeProjects ?? []);

		fetchShipAlerts(codeUrl);
		loading = false;
	}

	let shipAlertsToken = 0;
	async function fetchShipAlerts(currentCodeUrl: string) {
		const myToken = ++shipAlertsToken;
		const trimmed = currentCodeUrl.trim();
		const { data } = await api.GET('/api/projects/auth/{id}/ship-alerts', {
			params: { path: { id: Number(projectId) }, query: trimmed ? { codeUrl: trimmed } : {} },
		});
		// Drop stale responses: a newer fetch has already started.
		if (myToken !== shipAlertsToken) return;
		if (data) {
			hasPriorYswsSubmission = data.hasPriorYswsSubmission;
			priorYswsNames = data.priorYswsNames ?? [];
			hasApprovedSubmission = data.hasApprovedSubmission;
		}
	}

	let shipAlertsTimeout: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		// Debounced re-check whenever the code URL changes; skipped during the
		// initial load so first paint doesn't double-fetch.
		const url = codeUrl;
		if (loading) return;
		clearTimeout(shipAlertsTimeout);
		shipAlertsTimeout = setTimeout(() => fetchShipAlerts(url), 600);
	});

	$effect(() => {
		if (projectId) fetchProject(projectId);
	});

	function toggleHackatimeProject(name: string) {
		const next = new Set(selectedHackatimeNames);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		selectedHackatimeNames = next;
		if (next.size > 0) clearMissing('hackatime');
	}

	function clearMissing(field: string) {
		if (!missingFields.has(field)) return;
		const next = new Set(missingFields);
		next.delete(field);
		missingFields = next;
	}

	async function handleNext(e: SubmitEvent) {
		e.preventDefault();
		const required: [string, string, boolean][] = [
			['title', 'title', !!title.trim()],
			['description', 'description', !!description.trim()],
			['media', 'screenshot', !!mediaUrl],
			['demo-url', 'demo link', !!demoUrl.trim()],
			['code-url', 'code link', !!codeUrl.trim()],
			['readme-url', 'README link', !!readmeUrl.trim()],
			['journal-url', 'journal link', !isHardware || !!journalUrl.trim()],
			['hackatime', 'a Hackatime project', selectedHackatimeNames.size > 0],
		];
		const missing = required.filter(([, , ok]) => !ok);
		if (missing.length > 0) {
			missingFields = new Set(missing.map(([id]) => id));
			errorMsg = `Still needed: ${missing.map(([, label]) => label).join(', ')}.`;
			return;
		}
		missingFields = new Set();
		if (linksBlock) return;

		submitting = true;
		errorMsg = null;

		const [projectRes, hackatimeRes] = await Promise.all([
			api.PUT('/api/projects/auth/{id}', {
				params: { path: { id: Number(projectId) } },
				body: {
					projectTitle: title.trim(),
					projectType,
					description: description.trim(),
					playableUrl: demoUrl.trim(),
					repoUrl: codeUrl.trim(),
					readmeUrl: readmeUrl.trim(),
					screenshotUrl: mediaUrl!,
					...(isHardware && journalUrl.trim() ? { journalUrl: journalUrl.trim() } : {}),
				},
			}),
			api.PUT('/api/projects/auth/{id}/hackatime-projects', {
				params: { path: { id: Number(projectId) } },
				body: { projectNames: Array.from(selectedHackatimeNames) },
			}),
		]);

		if (projectRes.data && hackatimeRes.data) {
			invalidateProjectCaches(projectId);
			invalidateCache();
			goto(`/app?window=ship&project=${projectId}&step=personal`);
		} else if (!projectRes.data) {
			errorMsg = apiErrorMessage(projectRes.error, 'Failed to save project. Please try again.');
		} else {
			errorMsg = apiErrorMessage(hackatimeRes.error, 'Failed to update Hackatime projects. Please try again.');
		}

		submitting = false;
	}
</script>

<div>
	<h1>Project details</h1>

	{#if loading}
		<p class="tk-muted">Loading…</p>
	{:else}
		{#if hasApprovedSubmission || hasPriorYswsSubmission}
			<p class="tk-muted alert-line">
				{#if hasApprovedSubmission}
					This is an update to an approved project, so say what you added or changed in the description.
				{:else}
					This was already submitted to another YSWS{#if priorYswsNames.length > 0}
						({formatYswsList(priorYswsNames)}){/if}. If this is an update, say what you added or changed in the
					description.
				{/if}
			</p>
		{/if}

		<form class="wide" onsubmit={handleNext} novalidate>
			<div class="columns">
				<div class="col">
					<div class="pair">
						<label>
							Title
							<input
								type="text"
								maxlength={30}
								bind:value={title}
								aria-invalid={missingFields.has('title')}
								oninput={() => title.trim() && clearMissing('title')}
							/>
						</label>
						<label>
							Type
							<select bind:value={projectType}>
								{#each projectTypes as option (option.value)}
									<option value={option.value}>{option.label}</option>
								{/each}
							</select>
						</label>
					</div>

					<label>
						Description (markdown works)
						<textarea
							rows="3"
							bind:value={description}
							placeholder="What is it, and how do you play? Re-shipping? Say what changed."
							aria-invalid={missingFields.has('description')}
							oninput={() => description.trim() && clearMissing('description')}
						></textarea>
					</label>

					<div class:missing={missingFields.has('hackatime')}>
						<HackatimeSelect
							projects={allHackatimeProjects}
							selectedNames={selectedHackatimeNames}
							onToggle={toggleHackatimeProject}
							maxHeight="clamp(100px, 15vh, 200px)"
						/>
					</div>
				</div>

				<div class="col">
					<UrlField
						label="Demo link"
						placeholder="https://you.itch.io/your-game"
						bind:value={demoUrl}
						bind:status={demoStatus}
						missing={missingFields.has('demo-url')}
						skipped={skipLinkCheck}
						oninput={() => clearMissing('demo-url')}
					/>
					<UrlField
						label="Code link"
						kind="repo"
						placeholder="https://github.com/you/your-game"
						bind:value={codeUrl}
						bind:status={codeStatus}
						missing={missingFields.has('code-url')}
						skipped={skipLinkCheck}
						oninput={() => clearMissing('code-url')}
					/>
					<UrlField
						label="README link"
						placeholder="filled in from your code link"
						bind:value={readmeUrl}
						bind:status={readmeStatus}
						missing={missingFields.has('readme-url')}
						skipped={skipLinkCheck}
						hint={readmeAutofilled ? 'Filled in from your repo. Change it if your README lives somewhere else.' : null}
						oninput={() => {
							readmeAutofilled = false;
							clearMissing('readme-url');
						}}
					/>
					{#if isHardware}
						<UrlField
							label="JOURNAL.md link"
							placeholder="https://github.com/you/your-project/blob/main/JOURNAL.md"
							bind:value={journalUrl}
							bind:status={journalStatus}
							missing={missingFields.has('journal-url')}
							skipped={skipLinkCheck}
							oninput={() => clearMissing('journal-url')}
						/>
					{/if}

					<div class:missing={missingFields.has('media')}>
						<FileUpload
							compact
							hideHint
							bind:mediaUrl
							bind:mediaPreview
							onerror={(msg) => (errorMsg = msg)}
							onupload={() => clearMissing('media')}
						/>
					</div>

					<!-- what's in the way, and the skip, right beside next -->
					<div class="foot">
						{#if errorMsg}
							<p role="alert">{errorMsg}</p>
						{:else if hasTypos}
							<p role="alert">Fix the link marked above to keep going.</p>
						{:else if unreachable > 0 && !skipLinkCheck}
							<p class="skip">
								{unreachable === 1 ? "One link didn't" : "Some links didn't"} load for us. If it works for you,
								<button type="button" class="tk-plain" onclick={() => (skipLinkCheck = true)}>skip the link check</button>.
							</p>
						{:else if skipLinkCheck && unreachable > 0}
							<p class="tk-muted skip">
								Link check skipped. A reviewer will open each link themselves.
								<button type="button" class="tk-plain" onclick={() => (skipLinkCheck = false)}>undo</button>
							</p>
						{/if}

						<div class="tk-actions">
							<a href={`/app?window=ship&project=${projectId}&step=presubmit`} class="tk-button tk-button--ghost">back</a>
							<button type="submit" class="tk-button--grass" disabled={submitting || linksBlock}>
								{submitting ? 'saving…' : checkingLinks ? 'checking links…' : 'next'}
							</button>
						</div>
					</div>
				</div>
			</div>
		</form>
	{/if}
</div>

<style>
	/* two columns, so the whole step fits on one screen (wider than the theme's
	   640px forms) */
	form.wide {
		max-width: none;
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 0 40px;
	}

	.col {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.pair {
		display: grid;
		grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
		gap: 0 16px;
	}

	.pair label,
	.col > label {
		display: block;
	}

	textarea {
		resize: vertical;
	}

	/* two lines on a short screen, so the step still fits without scrolling */
	@media (max-height: 760px) {
		textarea {
			height: 74px;
		}
	}

	.alert-line {
		margin-bottom: 10px;
	}

	.missing :global(legend),
	.missing :global(label) {
		color: var(--danger);
	}

	/* the note, then back / next, pushed to the bottom of the right column */
	.foot {
		margin-top: auto;
		padding-top: 8px;
	}

	.foot p {
		margin: 0 0 4px;
		font-size: 18px;
		line-height: 1.35;
	}

	.foot .tk-actions {
		justify-content: flex-end;
		margin: 0;
	}

	.foot .tk-actions :global(.tk-button),
	.foot .tk-actions button {
		margin-bottom: 0;
	}

	.skip :global(.tk-plain) {
		font-size: inherit;
		font-style: italic;
	}

	@media (max-width: 860px) {
		.columns {
			grid-template-columns: 1fr;
		}
	}
</style>
