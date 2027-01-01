<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { FileUpload, HackatimeSelect } from '#lib/components/form/index.ts';
	import { editDataStore, fetchEditData, invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';

	type ProjectType = components['schemas']['CreateProjectDto']['projectType'];
	type UrlCheck = { status: 'idle' | 'checking' | 'ok' | 'error'; error: string | null };

	function extractApiError(err: unknown, fallback: string): string {
		if (!err || typeof err !== 'object') return fallback;
		const e = err as { error?: unknown; message?: unknown };
		const raw = e.error ?? e.message;
		if (Array.isArray(raw)) return raw.filter(Boolean).join(', ') || fallback;
		if (typeof raw === 'string' && raw.trim()) return raw;
		return fallback;
	}

	const projectTypes = [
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

	$effect(() => {
		fetchEditData(projectId).catch(() => {
			// Error is already in store
		});
	});

	let errorMsg = $state<string | null>(null);
	let title = $state('');
	let projectType = $state<ProjectType>('web_playable');
	let description = $state('');
	let demoUrl = $state('');
	let codeUrl = $state('');
	let readmeUrl = $state('');
	let journalUrl = $state('');
	let submitting = $state(false);
	let mediaUrl = $state<string | null>(null);
	let mediaPreview = $state<string | null>(null);
	let selectedHackatimeNames = $state<Set<string>>(new Set());

	let isHardware = $derived(projectType === 'hardware');

	// Populate the form once from the cached project
	let formPopulated = false;
	$effect(() => {
		const p = $editDataStore.project;
		if (!p || formPopulated || String(p.projectId) !== projectId) return;
		formPopulated = true;
		title = p.projectTitle ?? '';
		projectType = (p.projectType as ProjectType) || 'web_playable';
		description = p.description ?? '';
		demoUrl = p.playableUrl ?? '';
		codeUrl = p.repoUrl ?? '';
		readmeUrl = p.readmeUrl ?? '';
		journalUrl = p.journalUrl ?? '';
		mediaUrl = p.screenshotUrl ?? null;
		mediaPreview = p.screenshotUrl ?? null;
		// untrack so typing in a URL field doesn't re-run this effect
		untrack(() => {
			if (demoUrl) checkDemoUrl();
			if (codeUrl) checkCodeUrl();
			if (readmeUrl) checkReadmeUrl();
		});
	});

	$effect(() => {
		selectedHackatimeNames = new Set($editDataStore.linkedHackatimeProjects ?? []);
	});

	// --- URL validation ---
	function isValidUrl(url: string): boolean {
		try {
			new URL(url);
			return true;
		} catch {
			return false;
		}
	}

	const githubRepoRegex = /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+\/?$/;

	function isGitHubUrl(url: string): boolean {
		try {
			const { hostname } = new URL(url);
			return hostname === 'github.com' || hostname === 'www.github.com';
		} catch {
			return false;
		}
	}

	const demoCheck = $state<UrlCheck>({ status: 'idle', error: null });
	const codeCheck = $state<UrlCheck>({ status: 'idle', error: null });
	const readmeCheck = $state<UrlCheck>({ status: 'idle', error: null });

	// Resolves true if the backend could reach the URL.
	async function checkUrl(
		check: UrlCheck,
		url: string,
		opts: { unreachable: string; type?: 'repo'; formatError?: string | null },
	): Promise<boolean> {
		if (!url) {
			check.status = 'idle';
			check.error = null;
			return false;
		}
		const formatError = isValidUrl(url) ? (opts.formatError ?? null) : 'Invalid URL format';
		if (formatError) {
			check.status = 'error';
			check.error = formatError;
			return false;
		}

		check.status = 'checking';
		check.error = null;
		try {
			const { data } = await api.GET('/api/utils/check-url', {
				params: { query: { url, type: opts.type } },
			});
			check.error = data?.ok ? null : data?.error || `HTTP ${data?.status}`;
		} catch {
			check.error = opts.unreachable;
		}
		check.status = check.error ? 'error' : 'ok';
		return check.status === 'ok';
	}

	function checkDemoUrl() {
		checkUrl(demoCheck, demoUrl.trim(), {
			unreachable: "We couldn't reach your site. Please make sure the URL is correct and reachable.",
		});
	}

	async function checkCodeUrl() {
		const url = codeUrl.trim();
		const ok = await checkUrl(codeCheck, url, {
			type: 'repo',
			unreachable: "We couldn't reach your repository. Please make sure it's public and the URL is correct.",
			formatError:
				isGitHubUrl(url) && !githubRepoRegex.test(url)
					? 'GitHub URL should point to the repository root (e.g. https://github.com/user/repo), not a specific file or page.'
					: null,
		});
		if (ok && isGitHubUrl(url) && !readmeUrl.trim()) {
			readmeUrl = `${url.replace(/\/$/, '')}/blob/main/README.md`;
			checkReadmeUrl();
		}
	}

	function checkReadmeUrl() {
		checkUrl(readmeCheck, readmeUrl.trim(), {
			unreachable: "We couldn't reach your README. Please make sure the URL is correct and reachable.",
		});
	}

	// Check on blur, and 600ms after typing stops.
	function urlChecker(check: () => void) {
		let timeout: ReturnType<typeof setTimeout> | undefined;
		return {
			onblur: () => {
				clearTimeout(timeout);
				check();
			},
			oninput: () => {
				clearTimeout(timeout);
				timeout = setTimeout(check, 600);
			},
		};
	}

	const demoChecker = urlChecker(checkDemoUrl);
	const codeChecker = urlChecker(checkCodeUrl);
	const readmeChecker = urlChecker(checkReadmeUrl);

	let ignoreUrlErrors = $state(false);

	let hasUrlErrors = $derived(
		!ignoreUrlErrors &&
			(demoCheck.status === 'error' || codeCheck.status === 'error' || readmeCheck.status === 'error'),
	);

	let urlsChecking = $derived(
		demoCheck.status === 'checking' || codeCheck.status === 'checking' || readmeCheck.status === 'checking',
	);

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
		if (!title.trim() || !description.trim()) {
			errorMsg = 'Title and description are required';
			return;
		}

		if (hasUrlErrors) {
			errorMsg = 'Please fix the URL errors before saving.';
			return;
		}

		if (urlsChecking) {
			errorMsg = 'Please wait for URL checks to finish.';
			return;
		}

		submitting = true;
		errorMsg = null;

		const [projectRes, hackatimeRes] = await Promise.all([
			api.PUT('/api/projects/auth/{id}', {
				params: { path: { id: Number(projectId) } },
				body: {
					projectTitle: title.trim(),
					projectType,
					description: description.trim(),
					playableUrl: demoUrl.trim() || undefined,
					repoUrl: codeUrl.trim() || undefined,
					readmeUrl: readmeUrl.trim() || undefined,
					screenshotUrl: mediaUrl || undefined,
					...(isHardware && journalUrl.trim() ? { journalUrl: journalUrl.trim() } : {}),
				},
			}),
			api.PUT('/api/projects/auth/{id}/hackatime-projects', {
				params: { path: { id: Number(projectId) } },
				body: { projectNames: Array.from(selectedHackatimeNames) },
			}),
		]);

		if (projectRes.data && hackatimeRes.data) {
			// Clear this project's detail/edit caches and the projects list so
			// fresh data loads when navigating back
			invalidateProjectCaches(projectId);
			invalidateCache();
			goto(`/app?window=project&project=${projectId}`);
		} else if (!projectRes.data) {
			errorMsg = extractApiError(projectRes.error, 'Failed to update project. Please try again.');
		} else {
			errorMsg = extractApiError(hackatimeRes.error, 'Failed to update Hackatime projects. Please try again.');
		}

		submitting = false;
	}
</script>

<div>
	{#snippet urlCheckStatus(check: UrlCheck)}
		{#if check.status === 'checking'}
			<p>Checking…</p>
		{:else if check.status === 'error' && check.error}
			<p>
				{check.error}
				{#if !ignoreUrlErrors}
					<button type="button" onclick={() => (ignoreUrlErrors = true)}>Bypass link check</button>
				{/if}
			</p>
		{/if}
	{/snippet}

	<a href="/app?window=project&project={projectId}" class="tk-back">← back to project</a>

	<h1>Edit project</h1>

	{#if $editDataStore.loading}
		<p>Loading…</p>
	{:else if $editDataStore.error}
		<p role="alert">{$editDataStore.error}</p>
	{:else}
		<form onsubmit={handleSubmit}>
			<div>
				<label for="title">Title</label>
				<input id="title" bind:value={title} />
			</div>
			<div>
				<label for="project-type">Project type</label>
				<select id="project-type" bind:value={projectType}>
					{#each projectTypes as type (type.value)}
						<option value={type.value}>{type.label}</option>
					{/each}
				</select>
			</div>
			<div>
				<label for="description">Description (markdown works)</label>
				<textarea id="description" rows={4} bind:value={description}></textarea>
			</div>
			<FileUpload bind:mediaUrl bind:mediaPreview onerror={(msg) => (errorMsg = msg)} />
			<div>
				<label for="demo-url">Demo URL</label>
				<input
					id="demo-url"
					type="url"
					placeholder="https://username.itch.io/mygame"
					bind:value={demoUrl}
					onblur={demoChecker.onblur}
					oninput={demoChecker.oninput}
				/>
				{@render urlCheckStatus(demoCheck)}
			</div>
			<div>
				<label for="code-url">Code URL</label>
				<input
					id="code-url"
					type="url"
					placeholder="https://github.com/username/myproject"
					bind:value={codeUrl}
					onblur={codeChecker.onblur}
					oninput={codeChecker.oninput}
				/>
				{@render urlCheckStatus(codeCheck)}
			</div>
			<div>
				<label for="readme-url">README URL</label>
				<input
					id="readme-url"
					type="url"
					placeholder="https://github.com/username/myproject/blob/main/README.md"
					bind:value={readmeUrl}
					onblur={readmeChecker.onblur}
					oninput={readmeChecker.oninput}
				/>
				{@render urlCheckStatus(readmeCheck)}
			</div>
			{#if isHardware}
				<div>
					<label for="journal-url">JOURNAL.md URL</label>
					<input
						id="journal-url"
						type="url"
						placeholder="https://github.com/username/repo/blob/main/JOURNAL.md"
						bind:value={journalUrl}
					/>
				</div>
			{/if}
			<HackatimeSelect
				projects={$editDataStore.allHackatimeProjects}
				selectedNames={selectedHackatimeNames}
				onToggle={toggleHackatimeProject}
				loading={$editDataStore.hackatimeLoading}
			/>

			{#if errorMsg}
				<p role="alert">{errorMsg}</p>
			{/if}
			<button type="submit" disabled={submitting || hasUrlErrors || urlsChecking}>
				{submitting ? 'Saving…' : 'Save changes'}
			</button>
		</form>
	{/if}
</div>
