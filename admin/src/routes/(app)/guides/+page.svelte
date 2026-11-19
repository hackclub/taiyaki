<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { Button } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';

	type Guide = components['schemas']['AdminGuideResponse'];

	let loading = $state(true);
	let loadError = $state('');
	let guides = $state<Guide[]>([]);
	let orderError = $state('');

	onMount(async () => {
		const { data, error } = await api.GET('/api/help/admin/guides');
		if (error || !data) loadError = 'Could not load guides.';
		else guides = data;
		loading = false;
	});

	// Moves a guide up or down one place and saves the new order.
	async function move(index: number, by: -1 | 1) {
		const to = index + by;
		if (to < 0 || to >= guides.length) return;
		const before = guides.slice();
		const next = guides.slice();
		[next[index], next[to]] = [next[to], next[index]];
		guides = next;
		orderError = '';
		const { error } = await api.PUT('/api/help/admin/guides/order', {
			body: { ids: next.map((g) => g.guideId) },
		});
		if (error) {
			guides = before;
			orderError = 'Could not save the new order. Reload and try again.';
		}
	}
</script>

<div class="p-6">
	<div class="mx-auto max-w-3xl space-y-4">
		<div class="flex items-center justify-between gap-4">
			<div>
				<h1 class="text-2xl font-semibold text-ds-text">Guides</h1>
				<p class="mt-1 text-sm text-ds-text-secondary">Shown in the dashboard's guides window, in this order.</p>
			</div>
			<a
				href={resolve('guides/new')}
				class="shrink-0 rounded-lg border border-ds-border bg-ds-surface px-3 py-1.5 text-sm font-medium text-ds-text shadow-(--color-ds-shadow) hover:border-ds-text-secondary"
			>
				+ New guide
			</a>
		</div>

		{#if orderError}
			<p class="text-sm text-ds-red">{orderError}</p>
		{/if}

		{#if loading}
			<p class="text-sm text-ds-text-secondary">Loading guides...</p>
		{:else if loadError}
			<p class="text-sm text-ds-red">{loadError}</p>
		{:else if guides.length === 0}
			<p class="text-sm text-ds-text-secondary">No guides yet.</p>
		{:else}
			<ol class="space-y-3">
				{#each guides as g, i (g.guideId)}
					<li class="flex items-center gap-3 rounded-lg border border-ds-border bg-ds-surface2 p-3 shadow-(--color-ds-shadow)">
						<div class="flex flex-col gap-1">
							<Button variant="ghost" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</Button>
							<Button variant="ghost" onclick={() => move(i, 1)} disabled={i === guides.length - 1} aria-label="Move down">↓</Button>
						</div>
						<a href={resolve(`guides/${g.guideId}`)} class="flex min-w-0 flex-1 items-center justify-between gap-4">
							<div class="flex min-w-0 flex-col gap-1">
								<div class="flex flex-wrap items-center gap-2">
									<span class="text-base font-semibold text-ds-text">{g.title}</span>
									{#if !g.isActive}
										<span class="rounded bg-red-600/20 px-1.5 py-0.5 text-xs text-red-700 dark:text-red-300">Hidden</span>
									{/if}
								</div>
								{#if g.summary}
									<p class="truncate text-xs text-ds-text-secondary">{g.summary}</p>
								{/if}
							</div>
							<span class="shrink-0 text-xs text-ds-text">Edit &rarr;</span>
						</a>
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</div>
