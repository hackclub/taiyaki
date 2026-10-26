<script lang="ts">
	import { api } from '$lib/api';
	import { invalidateAllProjectCaches } from '$lib/store/projectDetailCache';

	interface Props {
		linked?: boolean;
	}

	let { linked = $bindable(false) }: Props = $props();

	let status = $state<'loading' | 'unlinked' | 'linked' | 'invalid'>('loading');
	let linking = $state(false);
	let pollInterval: ReturnType<typeof setInterval> | null = null;
	let popup: Window | null = null;

	async function checkStatus() {
		const wasLinked = status === 'linked';
		const { data } = await api.GET('/api/hackatime/account');
		if (data?.hasHackatimeAccount && data?.tokenValid) {
			status = 'linked';
			// Project/edit caches may hold "no hackatime projects" entries captured
			// before the user linked. Clear them on the linking edge so the next
			// detail/hackatime page mount refetches against the live account.
			if (!wasLinked) {
				invalidateAllProjectCaches();
			}
			stopPolling();
		} else if (data?.hasHackatimeAccount && !data?.tokenValid) {
			status = 'invalid';
		} else {
			status = 'unlinked';
		}
	}

	function stopPolling() {
		if (pollInterval) {
			clearInterval(pollInterval);
			pollInterval = null;
		}
		popup = null;
		linking = false;
	}

	function pollStatus() {
		pollInterval = setInterval(() => {
			// If the popup was closed without completing, stop polling
			if (popup?.closed) {
				checkStatus().then(() => {
					if (status !== 'linked') stopPolling();
				});
				return;
			}
			checkStatus();
		}, 2000);
	}

	async function handleClick() {
		if (status === 'linked' || status === 'loading' || linking) return;

		linking = true;
		const { data } = await api.GET('/api/hackatime/link');
		if (data?.url) {
			popup = window.open(data.url, '_blank');
			pollStatus();
		} else {
			linking = false;
		}
	}

	$effect(() => {
		checkStatus();
		return () => stopPolling();
	});

	$effect(() => {
		linked = status === 'linked';
	});
</script>

<button type="button" onclick={handleClick} disabled={status === 'loading' || status === 'linked'}>
	{#if status === 'loading'}
		Checking Hackatime…
	{:else if status === 'linked'}
		Hackatime linked
	{:else if linking}
		Waiting… finish linking in the new tab
	{:else if status === 'invalid'}
		Hackatime token expired, click to relink
	{:else}
		Link Hackatime
	{/if}
</button>
