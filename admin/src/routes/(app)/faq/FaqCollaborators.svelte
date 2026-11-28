<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { Button, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';

	type Person = components['schemas']['FaqEditorResponse'];

	let editors = $state<Person[]>([]);
	let loading = $state(true);
	let error = $state('');

	let query = $state('');
	let results = $state<Person[]>([]);
	let searching = $state(false);
	let busyId = $state<number | null>(null);
	let confirmRemove = $state<number | null>(null);

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) =>
		(e as { error?: string; message?: string })?.error ?? (e as { message?: string })?.message;

	onMount(async () => {
		const { data, error: e } = await api.GET('/api/help/admin/faq/editors');
		if (e || !data) error = errorText(e) ?? "Couldn't load collaborators.";
		else editors = data;
		loading = false;
	});

	// Search as you type, a moment after the last keystroke.
	let timer: ReturnType<typeof setTimeout> | undefined;
	let latest = 0;
	$effect(() => {
		const q = query.trim();
		clearTimeout(timer);
		if (q.length < 2) {
			results = [];
			searching = false;
			return;
		}
		searching = true;
		timer = setTimeout(async () => {
			const mine = ++latest;
			const { data } = await api.GET('/api/help/admin/faq/editors/search', { params: { query: { q } } });
			if (mine !== latest) return;
			results = data ?? [];
			searching = false;
		}, 250);
		return () => clearTimeout(timer);
	});

	async function add(p: Person) {
		busyId = p.userId;
		error = '';
		const { data, error: e } = await api.POST('/api/help/admin/faq/editors', { body: { userId: p.userId } });
		busyId = null;
		if (e || !data) {
			error = errorText(e) ?? `Couldn't add ${p.name}.`;
			return;
		}
		if (!editors.some((x) => x.userId === data.userId)) {
			editors = [...editors, data].sort((a, b) => a.name.localeCompare(b.name));
		}
		query = '';
	}

	async function remove(p: Person) {
		busyId = p.userId;
		error = '';
		const { error: e } = await api.DELETE('/api/help/admin/faq/editors/{userId}', {
			params: { path: { userId: p.userId } },
		});
		busyId = null;
		confirmRemove = null;
		if (e) {
			error = errorText(e) ?? `Couldn't remove ${p.name}.`;
			return;
		}
		editors = editors.filter((x) => x.userId !== p.userId);
	}
</script>

<section class="space-y-3 rounded-lg border border-ds-border bg-ds-surface px-4 py-3">
	<div>
		<h2 class="text-base font-semibold text-ds-text">Collaborators</h2>
		<p class="text-xs text-ds-text-secondary">
			People here can sign into the admin dashboard and edit the FAQ and guides, and nothing else. Admins
			and event viewers can already edit them.
		</p>
	</div>

	{#if loading}
		<p class="text-sm text-ds-text-secondary">Loading...</p>
	{:else}
		{#if editors.length === 0}
			<p class="text-sm text-ds-text-secondary">No collaborators yet.</p>
		{:else}
			<ul class="divide-y divide-ds-border rounded-lg border border-ds-border">
				{#each editors as p (p.userId)}
					<li class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
						<span class="font-medium text-ds-text">{p.name}</span>
						<span class="text-xs text-ds-text-secondary">{p.email}</span>
						<span class="ml-auto flex items-center gap-2">
							{#if confirmRemove === p.userId}
								<Button variant="reject" onclick={() => remove(p)} disabled={busyId === p.userId}>Remove access</Button>
								<Button variant="ghost" onclick={() => (confirmRemove = null)}>Keep</Button>
							{:else}
								<Button variant="ghost" onclick={() => (confirmRemove = p.userId)}>Remove</Button>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="space-y-1">
			<TextField aria-label="Find someone to add" placeholder="Add someone: name, email or Slack ID" bind:value={query} />
			{#if query.trim().length >= 2}
				{#if searching && results.length === 0}
					<p class="text-xs text-ds-text-secondary">Searching…</p>
				{:else if results.length === 0}
					<p class="text-xs text-ds-text-secondary">Nobody found. They need to have signed into Taiyaki once.</p>
				{:else}
					<ul class="divide-y divide-ds-border rounded-lg border border-ds-border">
						{#each results as p (p.userId)}
							<li class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
								<span class="font-medium text-ds-text">{p.name}</span>
								<span class="text-xs text-ds-text-secondary">{p.email}</span>
								<span class="ml-auto">
									{#if p.isEditor || editors.some((x) => x.userId === p.userId)}
										<span class="text-xs text-ds-text-secondary">Already a collaborator</span>
									{:else if p.canEditAlready}
										<span class="text-xs text-ds-text-secondary">Can already edit</span>
									{:else}
										<Button variant="approve" onclick={() => add(p)} disabled={busyId === p.userId}>
											{busyId === p.userId ? 'Adding…' : 'Add'}
										</Button>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</div>
	{/if}

	{#if error}<p class="text-sm text-ds-red">{error}</p>{/if}
</section>
