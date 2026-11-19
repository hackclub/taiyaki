<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { userStore, DISPLAY_NAME_MAX_LENGTH } from '#lib/store/userCache.ts';

	// The name other players see on your projects and devlogs (explore, the
	// public project page) and on your sign. Only cosmetic: your real name for
	// shipping stays the one from Hack Club Auth. Empty goes back to your Slack
	// name. The backend does the real checks (user/display-name.ts); the length
	// here is just so you can't type past it.

	let name = $state('');
	let saved = $state('');
	let saving = $state(false);
	let status = $state<{ text: string; error?: boolean } | null>(null);

	// fill the box once the user has loaded (the window can open straight
	// from a ?window=profile link, before that)
	let filled = false;
	$effect(() => {
		if (filled || !$userStore.loaded) return;
		filled = true;
		name = saved = $userStore.customDisplayName ?? $userStore.fallbackName ?? '';
	});

	const trimmed = $derived(name.replace(/\s+/g, ' ').trim());
	const changed = $derived(trimmed !== saved);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!changed || saving) return;
		saving = true;
		status = null;
		const { data, error } = await api.PUT('/api/user/auth/display-name', {
			body: { displayName: trimmed || null },
		});
		saving = false;
		if (error || !data) {
			const message = (error as { message?: unknown } | undefined)?.message;
			status = {
				text: typeof message === 'string' ? message.toLowerCase() : "couldn't save that, try again",
				error: true,
			};
			return;
		}
		userStore.setDisplayName(data.customDisplayName, data.displayName);
		// a cleared name shows the Slack name it went back to
		name = saved = data.customDisplayName ?? $userStore.fallbackName ?? '';
		status = { text: 'saved!' };
	}
</script>

<form class="display-name" onsubmit={save}>
	<label for="display-name">display name</label>
	<small class="tk-muted">what other players see on your projects and devlogs</small>
	<input
		id="display-name"
		type="text"
		bind:value={name}
		maxlength={DISPLAY_NAME_MAX_LENGTH}
		placeholder={$userStore.fallbackName ?? 'your name'}
		autocomplete="nickname"
		spellcheck="false"
		disabled={saving}
	/>
	<div class="row">
		<button type="submit" class="tk-button--grass" disabled={!changed || saving}>
			{saving ? 'saving…' : 'save'}
		</button>
		<small class="tk-muted count">{name.length}/{DISPLAY_NAME_MAX_LENGTH}</small>
	</div>
	{#if status}
		<p class={status.error ? 'tk-error' : 'status'} role={status.error ? 'alert' : 'status'}>{status.text}</p>
	{/if}
</form>

<style>
	.display-name {
		margin: 0 0 24px;
		gap: 4px;
	}

	label {
		font-size: 20px;
	}

	small {
		font-size: 16px;
	}

	input {
		margin: 6px 0 4px !important;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.row button {
		margin: 8px 0 8px 6px;
	}

	.status,
	.tk-error {
		margin: 4px 0 0;
		font-size: 16px;
	}
</style>
