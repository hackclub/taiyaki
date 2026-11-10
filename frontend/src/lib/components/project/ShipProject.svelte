<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api, type components } from '#lib/api/index.ts';
	import FileUpload from '#lib/components/form/FileUpload.svelte';
	import HackatimeSelect from '#lib/components/form/HackatimeSelect.svelte';
	import { invalidateProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { invalidateCache } from '#lib/store/projectCache.ts';

	type ProjectType = components['schemas']['CreateProjectDto']['projectType'];
	type UrlStatus = 'idle' | 'checking' | 'ok' | 'error';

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
	let ignoreUrlErrors = $state(page.url.searchParams.get('bypass') === 'demo');

	let loading = $state(true);
	let title = $state('');
	let projectType = $state<ProjectType>('web_playable');
	let description = $state('');
	let demoUrl = $state('');
	let codeUrl = $state('');
	let readmeUrl = $state('');
	let journalUrl = $state('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let mediaUrl = $state<string | null>(null);
	let mediaPreview = $state<string | null>(null);

	let isHardware = $derived(projectType === 'hardware');

	let allHackatimeProjects = $state<{ name: string; total_seconds?: number }[]>([]);
	let selectedHackatimeNames = $state<Set<string>>(new Set());
	let hackatimeLoading = $state(true);

	let hasPriorYswsSubmission = $state(false);
	let priorYswsNames = $state<string[]>([]);
	let hasApprovedSubmission = $state(false);

	// Format ["A"], ["A", "B"], ["A", "B", "C"] into a readable English list.
	function formatYswsList(names: string[]): string {
		if (names.length === 0) return '';
		if (names.length === 1) return names[0];
		if (names.length === 2) return `${names[0]} and ${names[1]}`;
		return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
	}

	function apiErrorMessage(err: unknown, fallback: string): string {
		const e = err as { message?: string; error?: string } | undefined;
		return e?.message ?? e?.error ?? fallback;
	}

	// The check endpoint failing leaves no status to show, so say that plainly
	// instead of "HTTP undefined".
	function linkCheckFailed(status: number | undefined): string {
		return status
			? `That link returned an error (HTTP ${status}).`
			: "We couldn't check that link right now. You can bypass the link check below.";
	}

	let demoUrlStatus = $state<UrlStatus>('idle');
	let demoUrlError = $state<string | null>(null);

	let demoCheckTimeout: ReturnType<typeof setTimeout> | undefined;

	async function checkDemoUrl(url: string) {
		if (!url.trim() || !isValidUrl(url.trim())) {
			demoUrlStatus = 'idle';
			demoUrlError = null;
			return;
		}

		demoUrlStatus = 'checking';
		demoUrlError = null;

		try {
			const { data } = await api.GET('/api/utils/check-url', {
				params: { query: { url: url.trim() } },
			});

			if (data?.ok) {
				demoUrlStatus = 'ok';
				demoUrlError = null;
			} else {
				demoUrlStatus = 'error';
				demoUrlError = data?.error || linkCheckFailed(data?.status);
			}
		} catch {
			demoUrlStatus = 'error';
			demoUrlError = "We couldn't reach your site. Make sure the URL is correct and reachable.";
		}
	}

	function handleDemoUrlBlur() {
		handleFieldBlur('demo-url');
		clearTimeout(demoCheckTimeout);
		const url = demoUrl.trim();
		if (url && !isValidUrl(url)) {
			demoUrlStatus = 'error';
			demoUrlError = 'Invalid URL format';
		} else {
			checkDemoUrl(demoUrl);
		}
	}

	function handleDemoUrlInput() {
		clearTimeout(demoCheckTimeout);
		demoCheckTimeout = setTimeout(() => {
			const url = demoUrl.trim();
			if (url && !isValidUrl(url)) {
				demoUrlStatus = 'error';
				demoUrlError = 'Invalid URL format';
			} else {
				checkDemoUrl(demoUrl);
			}
		}, 600);
	}

	let codeUrlStatus = $state<UrlStatus>('idle');
	let codeUrlError = $state<string | null>(null);

	let codeCheckTimeout: ReturnType<typeof setTimeout> | undefined;

	const githubRepoRegex = /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+\/?$/;

	function isGitHubUrl(url: string): boolean {
		try {
			const { hostname } = new URL(url);
			return hostname === 'github.com' || hostname === 'www.github.com';
		} catch {
			return false;
		}
	}

	function validateCodeUrlFormat(url: string): string | null {
		if (!isValidUrl(url)) return 'Invalid URL format';
		if (isGitHubUrl(url) && !githubRepoRegex.test(url.trim())) return 'GitHub URL should point to the repository root (e.g. https://github.com/user/repo), not a specific file or page.';
		return null;
	}

	async function checkCodeUrl(url: string) {
		const trimmed = url.trim();
		if (!trimmed || !isValidUrl(trimmed)) {
			codeUrlStatus = 'idle';
			codeUrlError = null;
			return;
		}

		const formatError = validateCodeUrlFormat(trimmed);
		if (formatError) {
			codeUrlStatus = 'error';
			codeUrlError = formatError;
			return;
		}

		codeUrlStatus = 'checking';
		codeUrlError = null;

		try {
			const { data } = await api.GET('/api/utils/check-url', {
				params: { query: { url: trimmed, type: 'repo' } },
			});

			if (data?.ok) {
				codeUrlStatus = 'ok';
				codeUrlError = null;
				if (isGitHubUrl(trimmed) && !readmeUrl.trim()) {
					const repoBase = trimmed.replace(/\/$/, '');
					readmeUrl = `${repoBase}/blob/main/README.md`;
					checkReadmeUrl(readmeUrl);
				}
			} else {
				codeUrlStatus = 'error';
				codeUrlError = data?.error || linkCheckFailed(data?.status);
			}
		} catch {
			codeUrlStatus = 'error';
			codeUrlError = "We couldn't reach your repository. Make sure it's public and the URL is correct.";
		}
	}

	function handleCodeUrlBlur() {
		handleFieldBlur('code-url');
		clearTimeout(codeCheckTimeout);
		const url = codeUrl.trim();
		if (url && !isValidUrl(url)) {
			codeUrlStatus = 'error';
			codeUrlError = 'Invalid URL format';
		} else {
			checkCodeUrl(codeUrl);
		}
	}

	function handleCodeUrlInput() {
		clearTimeout(codeCheckTimeout);
		codeCheckTimeout = setTimeout(() => {
			const url = codeUrl.trim();
			if (url && !isValidUrl(url)) {
				codeUrlStatus = 'error';
				codeUrlError = 'Invalid URL format';
			} else {
				checkCodeUrl(codeUrl);
			}
		}, 600);
	}

	let readmeUrlStatus = $state<UrlStatus>('idle');
	let readmeUrlError = $state<string | null>(null);

	let readmeCheckTimeout: ReturnType<typeof setTimeout> | undefined;

	async function checkReadmeUrl(url: string) {
		const trimmed = url.trim();
		if (!trimmed || !isValidUrl(trimmed)) {
			readmeUrlStatus = 'idle';
			readmeUrlError = null;
			return;
		}

		readmeUrlStatus = 'checking';
		readmeUrlError = null;

		try {
			const { data } = await api.GET('/api/utils/check-url', {
				params: { query: { url: trimmed } },
			});

			if (data?.ok) {
				readmeUrlStatus = 'ok';
				readmeUrlError = null;
			} else {
				readmeUrlStatus = 'error';
				readmeUrlError = data?.error || linkCheckFailed(data?.status);
			}
		} catch {
			readmeUrlStatus = 'error';
			readmeUrlError = "We couldn't reach your README. Make sure the URL is correct and reachable.";
		}
	}

	function handleReadmeUrlBlur() {
		handleFieldBlur('readme-url');
		clearTimeout(readmeCheckTimeout);
		const url = readmeUrl.trim();
		if (url && !isValidUrl(url)) {
			readmeUrlStatus = 'error';
			readmeUrlError = 'Invalid URL format';
		} else {
			checkReadmeUrl(readmeUrl);
		}
	}

	function handleReadmeUrlInput() {
		clearTimeout(readmeCheckTimeout);
		readmeCheckTimeout = setTimeout(() => {
			const url = readmeUrl.trim();
			if (url && !isValidUrl(url)) {
				readmeUrlStatus = 'error';
				readmeUrlError = 'Invalid URL format';
			} else {
				checkReadmeUrl(readmeUrl);
			}
		}, 600);
	}

	let hasUrlErrors = $derived(
		!ignoreUrlErrors && (demoUrlStatus === 'error' || codeUrlStatus === 'error' || readmeUrlStatus === 'error')
	);

	let urlsChecking = $derived(
		demoUrlStatus === 'checking' || codeUrlStatus === 'checking' || readmeUrlStatus === 'checking'
	);

	let missingFields = $state<Set<string>>(new Set());

	function isValidUrl(url: string): boolean {
		try {
			new URL(url);
			return true;
		} catch {
			return false;
		}
	}

	function handleFieldBlur(fieldId: string) {
		const next = new Set(missingFields);

		if (fieldId === 'title' && title.trim()) next.delete('title');
		if (fieldId === 'description' && description.trim()) next.delete('description');
		if (fieldId === 'demo-url' && isValidUrl(demoUrl.trim())) next.delete('demo-url');
		if (fieldId === 'code-url' && isValidUrl(codeUrl.trim())) next.delete('code-url');
		if (fieldId === 'readme-url' && isValidUrl(readmeUrl.trim())) next.delete('readme-url');
		if (fieldId === 'journal-url' && isValidUrl(journalUrl.trim())) next.delete('journal-url');
		if (fieldId === 'media' && mediaUrl) next.delete('media');
		if (fieldId === 'hackatime' && selectedHackatimeNames.size > 0) next.delete('hackatime');

		missingFields = next;
	}

	async function fetchProject(id: string) {
		loading = true;
		hackatimeLoading = true;
		errorMsg = null;

		const [projectRes, allHackatimeRes, linkedHackatimeRes] = await Promise.all([
			api.GET('/api/projects/auth/{id}', { params: { path: { id: parseInt(id) } } }),
			api.GET('/api/hackatime/projects/all'),
			api.GET('/api/projects/auth/{id}/hackatime-projects', { params: { path: { id: parseInt(id) } } })
		]);

		if (projectRes.data) {
			const p = projectRes.data;
			title = p.projectTitle ?? '';
			projectType = (p.projectType as ProjectType) ?? 'web_playable';
			description = p.description ?? '';
			demoUrl = p.playableUrl ?? '';
			codeUrl = p.repoUrl ?? '';
			readmeUrl = p.readmeUrl ?? '';
			mediaUrl = p.screenshotUrl ?? null;
			mediaPreview = p.screenshotUrl ?? null;
			journalUrl = p.journalUrl ?? '';
			if (demoUrl) checkDemoUrl(demoUrl);
			if (codeUrl) checkCodeUrl(codeUrl);
			if (readmeUrl) checkReadmeUrl(readmeUrl);
		} else {
			errorMsg = 'Failed to load project';
		}

		if (allHackatimeRes.data) {
			allHackatimeProjects = allHackatimeRes.data.projects;
		}

		if (linkedHackatimeRes.data) {
			selectedHackatimeNames = new Set(linkedHackatimeRes.data.hackatimeProjects ?? []);
		}

		// Initial alert fetch uses whatever codeUrl was loaded from the project.
		// Subsequent codeUrl edits re-trigger this via the $effect below.
		fetchShipAlerts(codeUrl);

		loading = false;
		hackatimeLoading = false;
	}

	let shipAlertsToken = 0;
	async function fetchShipAlerts(currentCodeUrl: string) {
		const myToken = ++shipAlertsToken;
		const trimmed = currentCodeUrl.trim();
		const { data } = await api.GET('/api/projects/auth/{id}/ship-alerts', {
			params: {
				path: { id: Number(projectId) },
				query: trimmed ? { codeUrl: trimmed } : {}
			}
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
		if (next.has(name)) {
			next.delete(name);
		} else {
			next.add(name);
		}
		selectedHackatimeNames = next;
	}

	async function handleNext(e: SubmitEvent) {
		e.preventDefault();
		const missing = new Set<string>();
		const missingLabels: string[] = [];

		if (!title.trim()) {
			missing.add('title');
			missingLabels.push('Title');
		}
		if (!description.trim()) {
			missing.add('description');
			missingLabels.push('Description');
		}
		if (!demoUrl.trim()) {
			missing.add('demo-url');
			missingLabels.push('Demo URL');
		}
		if (!codeUrl.trim()) {
			missing.add('code-url');
			missingLabels.push('Code URL');
		}
		if (!readmeUrl.trim()) {
			missing.add('readme-url');
			missingLabels.push('README URL');
		}
		if (!mediaUrl) {
			missing.add('media');
			missingLabels.push('Screenshot');
		}
		if (isHardware && !journalUrl.trim()) {
			missing.add('journal-url');
			missingLabels.push('Journal URL');
		}
		if (selectedHackatimeNames.size === 0) {
			missing.add('hackatime');
			missingLabels.push('Hackatime Project');
		}

		if (missing.size > 0) {
			missingFields = missing;
			errorMsg = `Required: ${missingLabels.join(', ')}`;
			return;
		}

		if (hasUrlErrors) {
			errorMsg = 'Please fix the URL errors before continuing.';
			return;
		}

		if (urlsChecking) {
			errorMsg = 'Please wait for URL checks to finish.';
			return;
		}

		missingFields = new Set();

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
	{#snippet urlCheck(status: UrlStatus, error: string | null)}
		{#if status === 'checking'}
			<p>Checking link…</p>
		{:else if status === 'error' && error}
			<p>
				{error}
				{#if !ignoreUrlErrors}
					<button type="button" onclick={() => (ignoreUrlErrors = true)}>Bypass link check</button>
				{/if}
			</p>
		{/if}
	{/snippet}

	<h1>Project details</h1>

	{#if loading}
		<p>Loading…</p>
	{:else}
		<p>Fill out this information and make sure it looks correct.</p>

		{#if hasApprovedSubmission}
			<p>This is an update to an approved project. Note what was added or changed in your description.</p>
		{/if}
		{#if hasPriorYswsSubmission}
			<p>
				This project was already submitted to another YSWS{#if priorYswsNames.length > 0}
					({formatYswsList(priorYswsNames)}){/if}. If this is an update to that project, say what was added or
				changed in your description.
			</p>
		{/if}

		<form onsubmit={handleNext} novalidate>
			<label>
				Title
				<input
					type="text"
					bind:value={title}
					aria-invalid={missingFields.has('title')}
					onblur={() => handleFieldBlur('title')}
				/>
			</label>

			<label>
				Project type
				<select bind:value={projectType}>
					{#each projectTypes as option (option.value)}
						<option value={option.value}>{option.label}</option>
					{/each}
				</select>
			</label>

			<label>
				Description
				<textarea
					bind:value={description}
					aria-invalid={missingFields.has('description')}
					onblur={() => handleFieldBlur('description')}
				></textarea>
			</label>
			<p>If this is a resubmission, note what was updated since your previous submission.</p>

			<FileUpload
				bind:mediaUrl
				bind:mediaPreview
				onerror={(msg) => (errorMsg = msg)}
				onupload={() => handleFieldBlur('media')}
			/>

			<label>
				Demo URL
				<input
					type="url"
					placeholder="https://username.itch.io/mygame"
					bind:value={demoUrl}
					aria-invalid={missingFields.has('demo-url') || demoUrlStatus === 'error'}
					onblur={handleDemoUrlBlur}
					oninput={handleDemoUrlInput}
				/>
			</label>
			{@render urlCheck(demoUrlStatus, demoUrlError)}

			<label>
				Code URL
				<input
					type="url"
					placeholder="https://github.com/username/myproject"
					bind:value={codeUrl}
					aria-invalid={missingFields.has('code-url') || codeUrlStatus === 'error'}
					onblur={handleCodeUrlBlur}
					oninput={handleCodeUrlInput}
				/>
			</label>
			{@render urlCheck(codeUrlStatus, codeUrlError)}

			<label>
				README URL
				<input
					type="url"
					placeholder="https://github.com/username/myproject/blob/main/README.md"
					bind:value={readmeUrl}
					aria-invalid={missingFields.has('readme-url') || readmeUrlStatus === 'error'}
					onblur={handleReadmeUrlBlur}
					oninput={handleReadmeUrlInput}
				/>
			</label>
			{@render urlCheck(readmeUrlStatus, readmeUrlError)}

			{#if isHardware}
				<label>
					JOURNAL.md URL
					<input
						type="url"
						placeholder="https://github.com/username/repo/blob/main/JOURNAL.md"
						bind:value={journalUrl}
						aria-invalid={missingFields.has('journal-url')}
						onblur={() => handleFieldBlur('journal-url')}
					/>
				</label>
			{/if}

			<HackatimeSelect
				projects={allHackatimeProjects}
				selectedNames={selectedHackatimeNames}
				onToggle={(name) => {
					toggleHackatimeProject(name);
					handleFieldBlur('hackatime');
				}}
				loading={hackatimeLoading}
			/>

			{#if errorMsg}
				<p role="alert">{errorMsg}</p>
			{/if}

			<div class="tk-actions">
				<a href={`/app?window=ship&project=${projectId}&step=presubmit`} class="tk-button tk-button--ghost">back</a>
				<button type="submit" class="tk-button--grass" disabled={submitting || hasUrlErrors || urlsChecking}>
					{submitting ? 'saving…' : 'next'}
				</button>
			</div>
		</form>
	{/if}
</div>
