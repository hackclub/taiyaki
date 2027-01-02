<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { Button, Checkbox, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';

	type Person = components['schemas']['ShokuPersonResponse'];

	let query = $state('');
	let people = $state<Person[]>([]);
	let person = $state<Person | null>(null);
	let amount = $state<string | number>(1);
	let gold = $state(false);
	let giving = $state(false);
	let error = $state('');
	let done = $state('');
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	let searchSeq = 0;

	const count = $derived(Number(amount));
	const canGive = $derived(!!person && Number.isInteger(count) && count >= 1 && count <= 1000 && !giving);

	function search() {
		clearTimeout(searchTimer);
		person = null;
		const q = query.trim();
		const seq = ++searchSeq;
		if (!q) {
			people = [];
			return;
		}
		// A pasted Slack ID is used as is, so people without an account can get fish too.
		if (/^[UW](?=[A-Z]*[0-9])[A-Z0-9]{8,}$/.test(q)) {
			person = { slackUserId: q, name: q, slackUsername: null };
			people = [];
			return;
		}
		searchTimer = setTimeout(async () => {
			const { data } = await api.GET('/api/admin/shoku/people', { params: { query: { q } } });
			// Only the newest search counts; older answers can land late.
			if (seq === searchSeq) people = data ?? [];
		}, 150);
	}

	function pick(p: Person) {
		person = p;
		query = p.name;
		people = [];
		searchSeq++;
	}

	async function give(e: SubmitEvent) {
		e.preventDefault();
		if (!canGive || !person) return;
		const to = person;
		const what = gold ? 'gold fish' : 'fish';
		giving = true;
		error = '';
		done = '';
		const { data, error: failed } = await api.POST('/api/admin/shoku/fish', {
			body: { slackUserId: to.slackUserId, amount: count, gold },
		});
		giving = false;
		if (failed || !data) {
			const f = failed as { error?: string; message?: string } | undefined;
			error = f?.error ?? f?.message ?? "Couldn't give the fish.";
			return;
		}
		done = `Gave ${to.name} ${count} ${what}. They now have ${data.fish} fish and ${data.goldFish} gold fish.`;
		// Cleared so a second click can't give them twice.
		person = null;
		query = '';
		amount = 1;
	}
</script>

<section class="space-y-3 rounded-lg border border-ds-border bg-ds-surface p-4">
	<div>
		<h2 class="text-base font-semibold text-ds-text">Give fish</h2>
		<p class="text-xs text-ds-text-secondary">Adds to their balance. Nothing is posted in Slack.</p>
	</div>

	<form class="flex flex-wrap items-center gap-3" onsubmit={give}>
		<div class="min-w-48 flex-1">
			<TextField bind:value={query} oninput={search} placeholder="Name or Slack ID" aria-label="Who gets fish" autocomplete="off" />
		</div>
		<div class="w-24">
			<TextField bind:value={amount} type="number" min="1" max="1000" step="1" aria-label="How many" />
		</div>
		<label class="flex items-center gap-2 text-sm text-ds-text-secondary">
			<Checkbox bind:checked={gold} /> Gold fish
		</label>
		<Button type="submit" variant="approve" disabled={!canGive}>{giving ? 'Giving…' : 'Give'}</Button>
	</form>

	{#if people.length}
		<ul class="rounded-lg border border-ds-border py-1">
			{#each people as p (p.slackUserId)}
				<li>
					<button type="button" class="flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm hover:bg-ds-bg" onclick={() => pick(p)}>
						<span class="font-medium text-ds-text">{p.name}</span>
						<span class="truncate text-xs text-ds-text-secondary">{p.slackUsername ? `@${p.slackUsername}` : p.slackUserId}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if error}<p class="text-sm text-ds-red">{error}</p>{/if}
	{#if done}<p class="text-sm text-ds-text">{done}</p>{/if}
</section>
