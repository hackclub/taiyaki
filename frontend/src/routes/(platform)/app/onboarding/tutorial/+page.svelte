<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '$lib/api';
	import HackatimeLinkButton from '$lib/components/HackatimeLinkButton.svelte';
	import LinkHackatimeStep from '$lib/components/LinkHackatimeStep.svelte';
	import { FileUpload } from '$lib/components/form';
	import { invalidateAllProjectCaches } from '$lib/store/projectDetailCache';

	let step = $state(1);
	let createdProjectId = $state<number | null>(null);
	let hackatimeLinked = $state(false);

	// Project form state
	let projectTitle = $state('');
	let projectDescription = $state('');
	let projectSubmitting = $state(false);
	let projectError = $state<string | null>(null);
	let mediaUrl = $state<string | null>(null);

	async function handleProjectSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!projectTitle.trim() || !projectDescription.trim()) {
			projectError = 'Title and description are required';
			return;
		}

		projectSubmitting = true;
		projectError = null;

		const { data, response } = await api.POST('/api/projects/auth', {
			body: {
				projectTitle: projectTitle.trim(),
				projectType: 'web_playable',
				projectDescription: projectDescription.trim(),
				screenshotUrl: mediaUrl || undefined,
			},
		});

		if (data) {
			invalidateAllProjectCaches();
			createdProjectId = data.projectId;
			step = 4;
		} else {
			let message = response.statusText || 'An unknown error occurred';
			try {
				const body = await response.json();
				if (body?.message) message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
			} catch {}
			projectError = `Failed to create project: ${message}`;
		}

		projectSubmitting = false;
	}
</script>

<h1>Your first project</h1>

{#if step === 1}
	<h2>Step 1: Set up your coding environment</h2>
	<p>
		Install an IDE (recommended).
		<a href="https://code.visualstudio.com/docs/setup/setup-overview" target="_blank" rel="noopener">Set up VS Code</a>
	</p>
	<p>Set up Hackatime (required).</p>
	<HackatimeLinkButton bind:linked={hackatimeLinked} />
	<button type="button" onclick={() => step++} disabled={!hackatimeLinked}>Continue</button>
{:else if step === 2}
	<h2>Step 2: Pick a project you want to work on</h2>
	<p>Once you've figured out what type of project you want to make, continue.</p>
	<button type="button" onclick={() => step++}>Continue</button>
{:else if step === 4 && createdProjectId !== null}
	<LinkHackatimeStep projectId={createdProjectId} onDone={() => goto('/app?post-onboarding')} />
{:else}
	<h2>Step 3: Create your project</h2>
	<p>You don't need a completed project. You can just put an idea for a new one, and change all of this later.</p>
	<form onsubmit={handleProjectSubmit}>
		<label for="title">Title</label>
		<input id="title" maxlength={30} bind:value={projectTitle} />

		<label for="description">Description</label>
		<textarea id="description" maxlength={500} rows={4} bind:value={projectDescription}></textarea>

		<FileUpload label="Screenshot (optional)" hideHint bind:mediaUrl onerror={(msg) => (projectError = msg)} />

		{#if projectError}
			<p>{projectError}</p>
		{/if}
		<button type="submit" disabled={projectSubmitting}>
			{projectSubmitting ? 'Creating…' : 'Create project'}
		</button>
	</form>
{/if}
