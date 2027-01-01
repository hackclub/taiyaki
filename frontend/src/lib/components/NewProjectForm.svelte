<script lang="ts">
	import { goto } from '$app/navigation';
	import HackatimeLinkButton from '#lib/components/HackatimeLinkButton.svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { FileUpload } from '#lib/components/form/index.ts';
	import { invalidateAllProjectCaches } from '#lib/store/projectDetailCache.ts';
	import { userStore } from '#lib/store/userCache.ts';

	type ProjectType = components['schemas']['CreateProjectDto']['projectType'];

	const projectTypes = [
		{ label: 'Windows Playable', value: 'windows_playable' },
		{ label: 'Mac Playable', value: 'mac_playable' },
		{ label: 'Linux Playable', value: 'linux_playable' },
		{ label: 'Web Playable', value: 'web_playable' },
		{ label: 'Cross-Platform Playable', value: 'cross_platform_playable' },
		{ label: 'Hardware', value: 'hardware' },
		{ label: 'Mobile App', value: 'mobile_app' },
	];

	let title = $state('');
	let projectType = $state<ProjectType>('web_playable');
	let description = $state('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let mediaUrl = $state<string | null>(null);
	let mediaPreview = $state<string | null>(null);
	let hackatimeLinked = $state(false);

	userStore.load();
	let agedOut = $derived($userStore.loaded && $userStore.agedOut);

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!title.trim() || !description.trim() || !hackatimeLinked) {
			errorMsg = 'Title, description, and Hackatime link are required';
			return;
		}

		submitting = true;
		errorMsg = null;

		const { data, response } = await api.POST('/api/projects/auth', {
			body: {
				projectTitle: title.trim(),
				projectType,
				projectDescription: description.trim(),
				screenshotUrl: mediaUrl || undefined,
			},
		});

		if (data) {
			// Invalidate all caches since we created a new project
			invalidateAllProjectCaches();
			// swap this window for the new project's window
			goto(`/app?window=project&project=${data.projectId}`, { replace: true });
		} else {
			let message = response.statusText || 'An unknown error occurred';
			try {
				const body = await response.json();
				if (body?.message) message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
			} catch {}
			errorMsg = `Failed to create project: ${message}`;
		}

		submitting = false;
	}
</script>

<a href="/app?window=projects" class="tk-back">← back to projects</a>

<h1>New project</h1>

{#if agedOut}
	<p>
		You've aged out of Hack Club, so you can't start new projects here. You can still finish and
		ship the projects you created before your 19th birthday.
	</p>
{:else}
	<form onsubmit={handleSubmit}>
		<div>
			<label for="title">Title</label>
			<input id="title" maxlength={30} bind:value={title} />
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
			<textarea id="description" maxlength={500} rows={4} bind:value={description}></textarea>
		</div>
		<FileUpload label="Screenshot" bind:mediaUrl bind:mediaPreview onerror={(msg) => (errorMsg = msg)} />
		<div>
			<HackatimeLinkButton bind:linked={hackatimeLinked} />
		</div>

		{#if errorMsg}
			<p role="alert">{errorMsg}</p>
		{/if}
		<button type="submit" disabled={submitting}>{submitting ? 'Creating…' : 'Create project'}</button>
	</form>
{/if}
