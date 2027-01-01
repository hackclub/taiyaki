<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { invalidateAllProjectCaches } from '#lib/store/projectDetailCache.ts';

	interface Props {
		linked?: boolean;
		// what it says before and after linking, and whether it reads as an
		// underlined link inside a sentence, or as a full button (onboarding,
		// where it's the one thing to do)
		label?: string;
		linkedLabel?: string;
		inline?: boolean;
		asButton?: boolean;
		// the button's class, to look like something other than a text link
		buttonClass?: string;
	}

	let {
		linked = $bindable(false),
		label = 'Link Hackatime',
		// "account", so it doesn't read as this project being linked
		linkedLabel = 'Hackatime account linked',
		inline = false,
		asButton = false,
		buttonClass = 'tk-plain link',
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

<!-- Once linked it's plain text, not a disabled button: the theme greys
     disabled buttons out, which left light tan on the tan window. -->
{#if status === 'linked'}
	<span class="done" class:inline class:chip={asButton}>{linkedLabel}</span>
{:else}
	<button
		type="button"
		class={asButton ? 'linkButton' : buttonClass}
		class:inline={inline && !asButton}
		onclick={handleClick}
		disabled={status === 'loading'}
	>
		{#if status === 'loading'}
			Checking Hackatime…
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
	/* .tk-plain's light tan accent barely shows on the window's tan, so this
	   uses the body brown. button.link outranks the theme's `.tk .tk-plain`. */
	button.link {
		color: var(--ink);
		text-underline-offset: 3px;
	}

	/* while it checks, a softer brown instead of the theme's greyed-out look */
	button.link:disabled {
		color: var(--ink-soft);
		opacity: 1;
		filter: none;
	}

	.done {
		color: var(--ink);
		font-style: italic;
	}

	/* sits in a sentence like a link */
	button.inline {
		display: inline;
		padding: 0;
		margin: 0;
		font: inherit;
		text-decoration: underline;
	}

	.done.inline {
		font-style: inherit;
	}

	/* the button version sits on its own, so no outer margin to fight with */
	button.linkButton {
		margin: 0;
	}

	/* once linked, a green "done" tag where the button was */
	.done.chip {
		display: inline-block;
		padding: 8px 16px 5px;
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		background: #d9f2c0;
		color: #2f6b0e;
		font-weight: 700;
	}
</style>
