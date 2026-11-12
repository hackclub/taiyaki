<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';

	type Choice = components['schemas']['ExploreNameSettingResponse']['exploreName'];

	// How other players see your name on your devlogs and projects in explore.
	// Saves as soon as you pick one.
	const OPTIONS: { value: Choice; label: string; hint: string }[] = [
		{ value: 'display', label: 'display name', hint: 'your Slack display name' },
		{ value: 'real', label: 'real name', hint: 'your first and last name' },
		{ value: 'anonymous', label: 'anonymous', hint: 'no name at all' },
	];

	let choice = $state<Choice | null>(null);
	let saving = $state(false);
	let status = $state<string | null>(null);

	onMount(async () => {
		const { data } = await api.GET('/api/explore/name-setting');
		choice = data?.exploreName ?? 'display';
	});

	async function pick(next: Choice) {
		if (next === choice || saving) return;
		const previous = choice;
		choice = next;
		saving = true;
		status = null;
		const { data, error } = await api.PUT('/api/explore/name-setting', {
			body: { exploreName: next },
		});
		saving = false;
		if (error || !data) {
			choice = previous;
			status = "couldn't save that, try again";
			return;
		}
		choice = data.exploreName;
		status = 'saved!';
	}
</script>

<fieldset class="names" disabled={choice === null || saving}>
	<legend>name on your devlogs in explore</legend>
	{#each OPTIONS as option (option.value)}
		<label>
			<input
				type="radio"
				name="explore-name"
				value={option.value}
				checked={choice === option.value}
				onchange={() => pick(option.value)}
			/>
			<span>{option.label}</span>
			<small class="tk-muted">{option.hint}</small>
		</label>
	{/each}
	{#if status}
		<p class="status" role="status">{status}</p>
	{/if}
</fieldset>

<style>
	.names {
		border: 0;
		margin: 0 0 24px;
		padding: 0;
		display: grid;
		gap: 10px;
	}

	legend {
		padding: 0;
		margin-bottom: 8px;
		font-size: 20px;
	}

	label {
		display: flex;
		align-items: baseline;
		gap: 10px;
		cursor: var(--cursor-hand);
	}

	small {
		font-size: 16px;
	}

	.status {
		margin: 4px 0 0;
		font-size: 16px;
	}
</style>
