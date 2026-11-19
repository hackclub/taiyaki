<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { Button, Checkbox, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';

	// One editable copy per question; `saved` is what the server has, so the
	// save button only lights up when something changed.
	type Row = {
		faqItemId: number;
		question: string;
		answer: string;
		isActive: boolean;
		saved: { question: string; answer: string; isActive: boolean };
		saving: boolean;
		confirmingDelete: boolean;
		error: string;
	};

	let loading = $state(true);
	let loadError = $state('');
	let rows = $state<Row[]>([]);

	let draft = $state({ question: '', answer: '', isActive: true });
	let adding = $state(false);
	let addError = $state('');
	let orderError = $state('');

	function toRow(item: { faqItemId: number; question: string; answer: string; isActive: boolean }): Row {
		return {
			faqItemId: item.faqItemId,
			question: item.question,
			answer: item.answer,
			isActive: item.isActive,
			saved: { question: item.question, answer: item.answer, isActive: item.isActive },
			saving: false,
			confirmingDelete: false,
			error: '',
		};
	}

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) => (e as { error?: string; message?: string })?.error ?? (e as { message?: string })?.message;

	const dirty = (r: Row) =>
		r.question !== r.saved.question || r.answer !== r.saved.answer || r.isActive !== r.saved.isActive;

	// When the backend has SLACK_FAQ_CANVAS_ID set, the FAQ is copied from the
	// Slack canvas and this page only shows it (edits would be undone).
	type CanvasStatus = components['schemas']['FaqCanvasStatusResponse'];
	const SLACK_DOCS = 'https://hackclub.enterprise.slack.com/docs/T0266FRGM/';
	let canvas = $state<CanvasStatus | null>(null);
	let syncing = $state(false);
	let syncError = $state('');
	const synced = $derived(!!canvas?.canvasId);

	async function loadRows() {
		const { data, error } = await api.GET('/api/help/admin/faq');
		if (error || !data) loadError = 'Could not load the FAQ.';
		else rows = data.map(toRow);
	}

	onMount(async () => {
		const [, status] = await Promise.all([loadRows(), api.GET('/api/help/admin/faq/canvas')]);
		if (status.data) canvas = status.data;
		loading = false;
	});

	async function syncNow() {
		syncing = true;
		syncError = '';
		const { data, error } = await api.POST('/api/help/admin/faq/canvas/sync');
		syncing = false;
		if (error || !data) {
			syncError = errorText(error) ?? 'Could not sync';
			return;
		}
		canvas = data;
		await loadRows();
	}

	const when = (d: string | null | undefined) =>
		d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

	async function add() {
		adding = true;
		addError = '';
		const { data, error } = await api.POST('/api/help/admin/faq', { body: draft });
		adding = false;
		if (error || !data) {
			addError = errorText(error) ?? 'Could not add it';
			return;
		}
		rows.push(toRow(data));
		draft = { question: '', answer: '', isActive: true };
	}

	async function save(r: Row) {
		r.saving = true;
		r.error = '';
		const { data, error } = await api.PUT('/api/help/admin/faq/{id}', {
			params: { path: { id: r.faqItemId } },
			body: { question: r.question, answer: r.answer, isActive: r.isActive },
		});
		r.saving = false;
		if (error || !data) {
			r.error = errorText(error) ?? 'Could not save';
			return;
		}
		r.saved = { question: data.question, answer: data.answer, isActive: data.isActive };
	}

	async function remove(r: Row) {
		r.saving = true;
		const { error } = await api.DELETE('/api/help/admin/faq/{id}', {
			params: { path: { id: r.faqItemId } },
		});
		r.saving = false;
		if (error) {
			r.error = 'Could not delete';
			return;
		}
		rows = rows.filter((x) => x.faqItemId !== r.faqItemId);
	}

	// Moves a question up or down one place and saves the new order.
	async function move(index: number, by: -1 | 1) {
		const to = index + by;
		if (to < 0 || to >= rows.length) return;
		const before = rows.slice();
		const next = rows.slice();
		[next[index], next[to]] = [next[to], next[index]];
		rows = next;
		orderError = '';
		const { error } = await api.PUT('/api/help/admin/faq/order', {
			body: { ids: next.map((r) => r.faqItemId) },
		});
		if (error) {
			rows = before;
			orderError = 'Could not save the new order. Reload and try again.';
		}
	}
</script>

<div class="p-6">
	<div class="mx-auto max-w-3xl space-y-6">
		<div>
			<h1 class="text-2xl font-semibold text-ds-text">FAQ</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Shows on the landing page and in the dashboard's faq window, in this order.
				{#if !synced}
					Answers can use <code>[links](https://…)</code>, <code>**bold**</code> and line breaks.
				{/if}
			</p>
		</div>

		{#if loading}
			<p class="text-sm text-ds-text-secondary">Loading...</p>
		{:else if loadError}
			<p class="text-sm text-ds-red">{loadError}</p>
		{:else if synced && canvas}
			<section class="space-y-2 rounded-lg border border-ds-border bg-ds-surface p-4">
				<p class="text-sm text-ds-text">
					This FAQ is copied from the
					<a class="underline" href={SLACK_DOCS + canvas.canvasId} target="_blank" rel="noopener noreferrer">FAQ Slack canvas</a>
					every 5 minutes. To change it, edit the canvas: each question goes on a quote line
					(<code>&gt;</code>) with its answer underneath.
				</p>
				<p class="text-xs text-ds-text-secondary">
					Last checked {when(canvas.lastCheckedAt as unknown as string)}
					{#if canvas.lastChangedAt}· last updated from the canvas {when(canvas.lastChangedAt as unknown as string)}{/if}
					{#if canvas.questionCount !== null}· {canvas.questionCount} questions{/if}
				</p>
				{#if canvas.lastError}
					<p class="text-sm text-ds-red">
						The last sync didn't work, so the FAQ wasn't changed: {canvas.lastError}
					</p>
				{/if}
				<div class="flex items-center gap-3">
					<Button onclick={syncNow} disabled={syncing}>{syncing ? 'Syncing...' : 'Sync now'}</Button>
					{#if syncError}<span class="text-sm text-ds-red">{syncError}</span>{/if}
				</div>
			</section>

			{#if rows.length === 0}
				<p class="text-sm text-ds-text-secondary">No questions yet. Players see "we'll have this soon".</p>
			{/if}

			<ol class="space-y-3">
				{#each rows as r, i (r.faqItemId)}
					<li class="space-y-1 rounded-lg border border-ds-border bg-ds-surface2 p-4 shadow-(--color-ds-shadow)">
						<p class="text-sm font-semibold text-ds-text"><span class="text-xs text-ds-text-secondary">#{i + 1}</span> {r.question}</p>
						<p class="whitespace-pre-line text-sm text-ds-text-secondary">{r.answer}</p>
					</li>
				{/each}
			</ol>
		{:else}
			{#if orderError}
				<p class="text-sm text-ds-red">{orderError}</p>
			{/if}

			{#if rows.length === 0}
				<p class="text-sm text-ds-text-secondary">No questions yet. Players see "we'll have this soon".</p>
			{/if}

			<ol class="space-y-3">
				{#each rows as r, i (r.faqItemId)}
					<li class="space-y-2 rounded-lg border border-ds-border bg-ds-surface2 p-4 shadow-(--color-ds-shadow)">
						<div class="flex items-center gap-2">
							<span class="text-xs text-ds-text-secondary">#{i + 1}</span>
							{#if !r.isActive}
								<span class="rounded bg-red-600/20 px-1.5 py-0.5 text-xs text-red-700 dark:text-red-300">Hidden</span>
							{/if}
							<div class="ml-auto flex gap-1">
								<Button variant="ghost" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</Button>
								<Button variant="ghost" onclick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down">↓</Button>
							</div>
						</div>
						<TextField aria-label="Question" placeholder="Question" bind:value={r.question} />
						<textarea
							aria-label="Answer"
							rows="3"
							placeholder="Answer"
							bind:value={r.answer}
							class="w-full rounded-lg border border-ds-border bg-ds-surface px-3 py-2 text-sm text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none"
						></textarea>
						<div class="flex flex-wrap items-center gap-3">
							<label class="flex items-center gap-2 text-sm text-ds-text-secondary">
								<Checkbox bind:checked={r.isActive} /> Shown to players
							</label>
							<div class="ml-auto flex flex-wrap items-center gap-2">
								{#if r.error}<span class="text-sm text-ds-red">{r.error}</span>{/if}
								<Button
									variant="approve"
									onclick={() => save(r)}
									disabled={r.saving || !dirty(r) || !r.question.trim() || !r.answer.trim()}
								>
									{r.saving ? 'Saving...' : dirty(r) ? 'Save' : 'Saved'}
								</Button>
								{#if r.confirmingDelete}
									<Button variant="reject" onclick={() => remove(r)} disabled={r.saving}>Confirm delete</Button>
									<Button variant="ghost" onclick={() => (r.confirmingDelete = false)}>Keep</Button>
								{:else}
									<Button variant="reject" onclick={() => (r.confirmingDelete = true)}>Delete</Button>
								{/if}
							</div>
						</div>
					</li>
				{/each}
			</ol>

			<section class="space-y-2 rounded-lg border border-ds-border bg-ds-surface p-4">
				<h2 class="text-lg font-semibold text-ds-text">Add a question</h2>
				<TextField aria-label="New question" placeholder="Question" bind:value={draft.question} />
				<textarea
					aria-label="New answer"
					rows="3"
					placeholder="Answer"
					bind:value={draft.answer}
					class="w-full rounded-lg border border-ds-border bg-ds-surface2 px-3 py-2 text-sm text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none"
				></textarea>
				<div class="flex flex-wrap items-center gap-3">
					<label class="flex items-center gap-2 text-sm text-ds-text-secondary">
						<Checkbox bind:checked={draft.isActive} /> Shown to players
					</label>
					<div class="ml-auto flex items-center gap-2">
						{#if addError}<span class="text-sm text-ds-red">{addError}</span>{/if}
						<Button
							variant="approve"
							onclick={add}
							disabled={adding || !draft.question.trim() || !draft.answer.trim()}
						>
							{adding ? 'Adding...' : 'Add question'}
						</Button>
					</div>
				</div>
			</section>
		{/if}
	</div>
</div>
