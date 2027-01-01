<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import LinkHackatimeStep from '#lib/components/LinkHackatimeStep.svelte';
	import { invalidateAllProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { fetchProjects } from '#lib/store/projectCache.ts';
	import SceneBackdrop from '#lib/components/SceneBackdrop.svelte';
	import Window from '#lib/components/Window.svelte';

	let hasProjects = $state<boolean | null>(null);
	const STEPS = ['experience', 'hackatime', 'project', 'link'] as const;
	// Each step gets its own history entry, so the browser's back button goes
	// back a step instead of leaving onboarding.
	const stepIndex = $derived(Math.min(page.state.onboardingStep ?? 0, STEPS.length - 1));
	const step = $derived(STEPS[stepIndex]);
	// set once the project exists; the link step needs it
	let createdProjectId = $state<number | null>(null);

	function nextStep() {
		goto('', { shallow: true, state: { onboardingStep: stepIndex + 1 } });
	}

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
	let hackatimeLinked = $state(false);

	async function handleProjectSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!projectTitle.trim() || !projectDescription.trim()) {
			projectError = 'Your project needs a name and a description';
			return;
		}

		projectSubmitting = true;
		projectError = null;

		const { data, response } = await api.POST('/api/projects/auth', {
			body: {
				projectTitle: projectTitle.trim(),
				projectType: 'web_playable',
				projectDescription: projectDescription.trim(),
			},
		});

		if (data) {
			invalidateAllProjectCaches();
			createdProjectId = data.projectId;
			// replaces the form's history entry, so back can't make a second project
			goto('', { shallow: true, replace: true, state: { onboardingStep: STEPS.indexOf('link') } });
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
<Window label="It's Taiyaki time!" narrow>
	<section>
		<h1 class="title">It's Taiyaki time!</h1>

		{#if hasProjects === null}
			<p class="tk-muted">Loading…</p>
		{:else if hasProjects}
			<p>You already have a project, so you're all set :)</p>
			<button type="button" onclick={completeOnboarding}>let's go!</button>
		{:else}
			<ol class="tk-steps" aria-label="Step {stepIndex + 1} of {STEPS.length}">
				{#each STEPS as s, i (s)}
					<li class:done={i < stepIndex} class:current={i === stepIndex}></li>
				{/each}
			</ol>

			{#if step === 'experience'}
				<h2>Have you built a project before?</h2>
				<p>If this is your first one, we'll walk you through it.</p>
				<div class="tk-actions">
					<button type="button" onclick={nextStep}>yep!</button>
					<button type="button" class="tk-button--ghost" onclick={() => goto('/app/onboarding/tutorial')}>
						nope, first time
					</button>
				</div>
			{:else if step === 'hackatime'}
				<h2>Set up Hackatime</h2>
				<p>
					Hackatime counts the hours you spend coding. Install the extension in your editor, then link
					your account so Taiyaki can see your time.
				</p>
				<div class="link-row">
					<HackatimeLinkButton
						bind:linked={hackatimeLinked}
						asButton
						label="link it now!"
						linkedLabel="your Hackatime's linked! awesome"
					/>
				</div>
				<div class="tk-actions">
					<button type="button" onclick={nextStep} disabled={!hackatimeLinked}>continue</button>
					{#if !hackatimeLinked}
						<span class="tk-muted">link Hackatime to continue</span>
					{/if}
				</div>
			{:else if step === 'link' && createdProjectId !== null}
				<LinkHackatimeStep projectId={createdProjectId} onDone={() => goto('/app?post-onboarding')} />
			{:else}
				<h2>Create your project</h2>
				<p>You can use an existing project or the idea for a new one. You can change all of this later.</p>
				<form onsubmit={handleProjectSubmit}>
					<label for="title">Project name</label>
					<input id="title" maxlength={30} placeholder="e.g. Cookie Clicker 3000" bind:value={projectTitle} />

					<label for="description">Description</label>
					<textarea
						id="description"
						maxlength={500}
						rows={4}
						placeholder="What's the game about? How do you play?"
						bind:value={projectDescription}
					></textarea>

					{#if projectError}
						<p role="alert">{projectError}</p>
					{/if}
					<button type="submit" disabled={projectSubmitting}>
						{projectSubmitting ? 'creating…' : 'create project'}
					</button>
				</form>
			{/if}
		{/if}
	</section>
</Window>

<style>
	/* sized to fit on one line in the narrow window */
	.title {
		font-size: clamp(26px, 4.6vw, 54px);
		white-space: nowrap;
	}

	/* the link button gets its own line, a little in from the text so its
	   drawn shadow isn't clipped */
	.link-row {
		margin: 4px 0 18px 8px;
	}
</style>
