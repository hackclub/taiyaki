<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { api } from '#lib/api/index.ts';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import LinkHackatimeStep from '#lib/components/LinkHackatimeStep.svelte';
	import { FileUpload } from '#lib/components/form/index.ts';
	import { invalidateAllProjectCaches } from '#lib/store/projectDetailCache.ts';
	import SceneBackdrop from '#lib/components/SceneBackdrop.svelte';
	import Window from '#lib/components/Window.svelte';

	// Each step gets its own history entry, so the browser's back button goes
	// back a step instead of leaving the tutorial.
	// the last step links the new project to Hackatime
	const STEP_COUNT = 4;
	const LINK_STEP = 3;
	const step = $derived(Math.min(page.state.onboardingStep ?? 0, STEP_COUNT - 1));
	let hackatimeLinked = $state(false);
	// set once the project exists; the link step needs it
	let createdProjectId = $state<number | null>(null);

	function nextStep() {
		goto('', { shallow: true, state: { onboardingStep: step + 1 } });
	}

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
			// replaces the form's history entry, so back can't make a second project
			goto('', { shallow: true, replace: true, state: { onboardingStep: LINK_STEP } });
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

<!-- the dashboard's world behind a window that can't be closed until
     onboarding is done -->
<SceneBackdrop />
<Window label="Your first project" width="min(860px, 92vw)">
	<section>
		<a href="/app/onboarding" class="tk-back">← back</a>
		<h1 class="title">Your first project</h1>

		<ol class="tk-steps" aria-label="Step {step + 1} of {STEP_COUNT}">
			{#each { length: STEP_COUNT }, s}
				<li class:done={s < step} class:current={s === step}></li>
			{/each}
		</ol>

		{#if step === 0}
			<h2>Set up your coding environment</h2>
			<p>
				Install an editor (recommended).
				<a href="https://code.visualstudio.com/docs/setup/setup-overview" target="_blank" rel="noopener">Set up VSCode</a>
			</p>
			<p>
				Then, set up Hackatime (required). It tracks the hours you spend coding.
				<HackatimeLinkButton
					bind:linked={hackatimeLinked}
					inline
					label="Link it now!"
					linkedLabel="Your Hackatime's linked! awesome"
				/>
			</p>
			<div class="tk-actions">
				<button type="button" onclick={nextStep} disabled={!hackatimeLinked}>continue</button>
			</div>
		{:else if step === 1}
			<h2>Pick something to make</h2>
			<p>
				Any game! Arcade game, rhythm game, FPS, cookie clicker type game, party games, anything! Take a sec
				to brainstorm !!
			</p>
			<button type="button" onclick={nextStep}>i've got my idea!</button>
		{:else if step === LINK_STEP && createdProjectId !== null}
			<LinkHackatimeStep projectId={createdProjectId} onDone={() => goto('/app?post-onboarding')} />
		{:else}
			<h2>Create your project</h2>
			<p>You'll be able to change this later! Just write down anything you've got now.</p>
			<form onsubmit={handleProjectSubmit}>
				<label for="title">Title</label>
				<input id="title" maxlength={30} bind:value={projectTitle} />

				<label for="description">Description</label>
				<textarea id="description" maxlength={500} rows={4} bind:value={projectDescription}></textarea>

				<FileUpload label="Screenshot (optional)" hideHint bind:mediaUrl onerror={(msg) => (projectError = msg)} />

				{#if projectError}
					<p role="alert">{projectError}</p>
				{/if}
				<button type="submit" disabled={projectSubmitting}>
					{projectSubmitting ? 'creating…' : 'create project'}
				</button>
			</form>
		{/if}
	</section>
</Window>

<style>
	/* one line, sitting close under the back link */
	section h1.title {
		margin-top: 4px;
		font-size: clamp(26px, 5vw, 64px);
		white-space: nowrap;
	}
</style>
