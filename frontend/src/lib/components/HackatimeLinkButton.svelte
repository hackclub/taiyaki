<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { invalidateAllProjectCaches } from '#lib/store/projectDetailCache.ts';

	interface Props {
		linked?: boolean;
		// what it says before and after linking, and whether it reads as an
		// underlined link inside a sentence
		label?: string;
		linkedLabel?: string;
		inline?: boolean;
	}

	let {
		linked = $bindable(false),
		label = 'Link Hackatime',
		linkedLabel = 'Hackatime linked',
		inline = false,
	}: Props = $props();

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

{#if inline && status === 'linked'}
	<span class="done">{linkedLabel}</span>
{:else}
	<button
		type="button"
		class="tk-plain"
		class:inline
		onclick={handleClick}
		disabled={status === 'loading' || status === 'linked'}
	>
		{#if status === 'loading'}
			Checking Hackatime…
		{:else if status === 'linked'}
			{linkedLabel}
		{:else if linking}
			Waiting… finish linking in the new tab
		{:else if status === 'invalid'}
			Hackatime token expired, click to relink
		{:else}
			{label}
		{/if}
	</button>
{/if}

<style>
	/* sits in a sentence like a link */
	.inline {
		display: inline;
		padding: 0;
		margin: 0;
		font: inherit;
		color: var(--ink);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.done {
		color: var(--ink);
	}
</style>
