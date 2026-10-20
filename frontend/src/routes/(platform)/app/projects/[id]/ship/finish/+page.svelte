<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api } from '$lib/api';
	import { invalidateProjectCaches } from '$lib/store/projectDetailCache';

	const projectId = $derived(page.params.id!);

	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		submitting = true;
		errorMsg = null;

		const { error } = await api.POST('/api/projects/auth/submissions', {
			body: { projectId: Number(projectId) },
		});

		if (!error) {
			invalidateProjectCaches(projectId);
			goto(`/app/projects/${projectId}`);
		} else {
			const err = error as { error?: string; message?: string } | undefined;
			errorMsg = err?.error ?? err?.message ?? 'Failed to submit project. Please try again.';
		}

		submitting = false;
	}
</script>

<h1>Submit project</h1>

<p>
	You won't be able to make any changes until your project is reviewed. You can resubmit your project once it's
	reviewed.
</p>

<form onsubmit={handleSubmit}>
	{#if errorMsg}
		<p role="alert">{errorMsg}</p>
	{/if}

	<a href={`/app/projects/${projectId}/ship/integrity`}>Back</a>
	<button type="submit" disabled={submitting}>
		{submitting ? 'Submitting…' : 'Submit'}
	</button>
</form>
