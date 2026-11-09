<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { api } from '#lib/api/index.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	let loading = $state(true);
	let reauthing = $state(false);
	let reauthError = $state<string | null>(null);

	async function init(id: string) {
		loading = true;

		// The /me response is untyped in the schema.
		const { data } = await api.GET('/api/user/auth/me');
		const user = data as { hasAddress?: boolean } | undefined;
		if (user?.hasAddress) {
			goto(`/app?window=ship&project=${id}&step=integrity`);
			return;
		}

		loading = false;
	}

	$effect(() => {
		if (projectId) init(projectId);
	});

	async function handleReauth() {
		reauthing = true;
		// Come back to this ship step, not the bare dashboard: the ship window
		// lives in the query string (?window=ship&project=…&step=personal).
		const { data } = await api
			.POST('/api/user/auth/sync', {
				body: { redirectPath: `${window.location.pathname}${window.location.search}` },
			})
			.catch(() => ({ data: undefined }));
		if (data) {
			window.location.href = data.url;
			return;
		}
		reauthError = "Couldn't start signing in again. Please try again.";
		reauthing = false;
	}
</script>

<div>
	<h1>Missing personal info</h1>

	{#if loading}
		<p>Loading…</p>
	{:else}
		<p>We're missing one or both of these:</p>
		<ul>
			<li>Your mailing address. We use it for record-keeping and statistics, and to ship you prizes.</li>
			<li>
				Eligibility through
				<a href="https://auth.hackclub.com/verifications/document" target="_blank" rel="noopener noreferrer">ID verification</a>
				on Hack Club Auth. Taiyaki never sees your ID.
			</li>
		</ul>
		<p>
			<a href="https://auth.hackclub.com/" target="_blank" rel="noopener noreferrer">Set this up on Hack Club Auth</a>,
			then press Re-auth.
		</p>

		<a href={`/app?window=ship&project=${projectId}&step=project`}>Back</a>
		<button type="button" onclick={handleReauth} disabled={reauthing}>
			{reauthing ? 'Redirecting…' : 'Re-auth'}
		</button>
		{#if reauthError}
			<p role="alert">{reauthError}</p>
		{/if}
	{/if}
</div>
