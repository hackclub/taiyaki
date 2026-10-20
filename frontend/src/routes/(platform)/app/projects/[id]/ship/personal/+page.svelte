<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { env } from '$env/dynamic/public';
	import { api } from '$lib/api';

	const projectId = $derived(page.params.id!);
	// TEMP: lets testing accounts without an address or IDV past this step.
	// The backend needs SKIP_PERSONAL_INFO_CHECK=true too, or the final submit fails.
	const canSkip = env.PUBLIC_SKIP_PERSONAL_INFO_CHECK === 'true';

	let loading = $state(true);
	let reauthing = $state(false);

	async function init(id: string) {
		loading = true;

		// The /me response is untyped in the schema.
		const { data } = await api.GET('/api/user/auth/me');
		const user = data as { hasAddress?: boolean } | undefined;
		if (user?.hasAddress) {
			goto(`/app/projects/${id}/ship/integrity`);
			return;
		}

		loading = false;
	}

	$effect(() => {
		if (projectId) init(projectId);
	});

	async function handleReauth() {
		reauthing = true;
		const { data } = await api.POST('/api/user/auth/sync', {
			body: { redirectPath: window.location.pathname },
		});
		if (data) {
			window.location.href = data.url;
		}
		reauthing = false;
	}
</script>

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

	<a href={`/app/projects/${projectId}/ship/project`}>Back</a>
	<button type="button" onclick={handleReauth} disabled={reauthing}>
		{reauthing ? 'Redirecting…' : 'Re-auth'}
	</button>
	{#if canSkip}
		<a href={`/app/projects/${projectId}/ship/integrity`}>Skip for now (testing)</a>
	{/if}
{/if}
