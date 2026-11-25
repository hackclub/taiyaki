<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import { FileUpload } from '$lib/components/form';
	import HackatimeLinkButton from '$lib/components/HackatimeLinkButton.svelte';
	import LinkHackatimeStep from '$lib/components/LinkHackatimeStep.svelte';
	import { invalidateAllProjectCaches } from '$lib/store/projectDetailCache';
	import { fetchProjects } from '$lib/store/projectCache';

	let hasProjects = $state<boolean | null>(null);
	let step = $state<'experience' | 'hackatime' | 'project' | 'link'>('experience');
	let createdProjectId = $state<number | null>(null);

	onMount(async () => {
		const projects = await fetchProjects().catch(() => []);
		hasProjects = Array.isArray(projects) && projects.length > 0;
	});

	async function completeOnboarding() {
		await api.POST('/api/user/auth/complete-onboarding');
		goto('/app?post-onboarding');
	}

	// Project form state
	let projectTitle = $state('');
	let projectDescription = $state('');
	let projectSubmitting = $state(false);
	let projectError = $state<string | null>(null);
	let mediaUrl = $state<string | null>(null);
	let hackatimeLinked = $state(false);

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
			step = 'link';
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

<h1>Welcome to Taiyaki</h1>

{#if hasProjects === null}
	<p>Loading…</p>
{:else if hasProjects}
	<p>You already have a project, so you're all set.</p>
	<button type="button" onclick={completeOnboarding}>Continue</button>
{:else if step === 'experience'}
	<p>Have you built a project before?</p>
	<button type="button" onclick={() => (step = 'hackatime')}>Yes</button>
	<button type="button" onclick={() => goto('/app/onboarding/tutorial')}>No, this is my first time</button>
{:else if step === 'hackatime'}
	<h2>Set up Hackatime</h2>
	<p>Install the Hackatime extension and link your Hackatime account to continue.</p>
	<HackatimeLinkButton bind:linked={hackatimeLinked} />
	<button type="button" onclick={() => (step = 'project')} disabled={!hackatimeLinked}>Continue</button>
{:else if step === 'link' && createdProjectId !== null}
	<LinkHackatimeStep projectId={createdProjectId} onDone={() => goto('/app?post-onboarding')} />
{:else}
	<h2>Create your project</h2>
	<p>You can use an existing project or the idea for a new one. You can change all of this later.</p>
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
