<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { Button, Checkbox, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { currentUser } from '#lib/auth.ts';
	import { hasRole } from '#lib/roles.ts';
	import FaqCollaborators from './FaqCollaborators.svelte';

	type Item = components['schemas']['AdminFaqItemResponse'];
	type CanvasStatus = components['schemas']['FaqCanvasStatusResponse'];

	// One row per question. `draft` is the open editor's copy, so cancelling
	// throws the edits away.
	type Row = {
		item: Item;
		draft: { question: string; answer: string; isActive: boolean } | null;
		saving: boolean;
		confirmingDelete: boolean;
		error: string;
	};

	const SLACK_DOCS = 'https://hackclub.enterprise.slack.com/docs/T0266FRGM/';

	let loading = $state(true);
	let loadError = $state('');
	let rows = $state<Row[]>([]);
	let orderError = $state('');

	let adding = $state(false);
	let addForm = $state({ question: '', answer: '' });
	let addSaving = $state(false);
	let addError = $state('');

	let canvas = $state<CanvasStatus | null>(null);
	let pushing = $state(false);
	let pushError = $state('');

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) =>
		(e as { error?: string; message?: string })?.error ?? (e as { message?: string })?.message;

	const toRow = (item: Item): Row => ({ item, draft: null, saving: false, confirmingDelete: false, error: '' });

	async function loadCanvas() {
		const { data } = await api.GET('/api/help/admin/faq/canvas');
		if (data) canvas = data;
	}

	// The canvas is updated a few seconds after a change; check back so the
	// status line catches up.
	let canvasTimer: ReturnType<typeof setTimeout> | undefined;
	function refreshCanvasSoon() {
		clearTimeout(canvasTimer);
		canvasTimer = setTimeout(async () => {
			await loadCanvas();
			if (canvas?.pending) refreshCanvasSoon();
		}, 5000);
	}

	onMount(() => {
		(async () => {
			const [{ data, error }] = await Promise.all([api.GET('/api/help/admin/faq'), loadCanvas()]);
			if (error || !data) loadError = 'Could not load the FAQ.';
			else rows = data.map(toRow);
			loading = false;
		})();
		return () => clearTimeout(canvasTimer);
	});

	async function add() {
		addSaving = true;
		addError = '';
		const { data, error } = await api.POST('/api/help/admin/faq', {
			body: { question: addForm.question.trim(), answer: addForm.answer.trim(), atStart: true },
		});
		addSaving = false;
		if (error || !data) {
			addError = errorText(error) ?? 'Could not add it';
			return;
		}
		rows.unshift(toRow(data));
		addForm = { question: '', answer: '' };
		adding = false;
		refreshCanvasSoon();
	}

	function edit(r: Row) {
		r.draft = { question: r.item.question, answer: r.item.answer, isActive: r.item.isActive };
		r.error = '';
	}

	async function save(r: Row) {
		if (!r.draft) return;
		r.saving = true;
		r.error = '';
		const { data, error } = await api.PUT('/api/help/admin/faq/{id}', {
			params: { path: { id: r.item.faqItemId } },
			body: { question: r.draft.question.trim(), answer: r.draft.answer.trim(), isActive: r.draft.isActive },
		});
		r.saving = false;
		if (error || !data) {
			r.error = errorText(error) ?? 'Could not save';
			return;
		}
		r.item = data;
		r.draft = null;
		refreshCanvasSoon();
	}

	async function toggleShown(r: Row) {
		r.saving = true;
		r.error = '';
		const { data, error } = await api.PUT('/api/help/admin/faq/{id}', {
			params: { path: { id: r.item.faqItemId } },
			body: { isActive: !r.item.isActive },
		});
		r.saving = false;
		if (error || !data) {
			r.error = errorText(error) ?? 'Could not save';
			return;
		}
		r.item = data;
		refreshCanvasSoon();
	}

	async function remove(r: Row) {
		r.saving = true;
		const { error } = await api.DELETE('/api/help/admin/faq/{id}', {
			params: { path: { id: r.item.faqItemId } },
		});
		r.saving = false;
		if (error) {
			r.error = errorText(error) ?? 'Could not delete';
			return;
		}
		rows = rows.filter((x) => x.item.faqItemId !== r.item.faqItemId);
		refreshCanvasSoon();
	}

	async function saveOrder(next: Row[], before: Row[]) {
		orderError = '';
		const { error } = await api.PUT('/api/help/admin/faq/order', {
			body: { ids: next.map((r) => r.item.faqItemId) },
		});
		if (error) {
			rows = before;
			orderError = 'Could not save the new order. Reload and try again.';
			return;
		}
		refreshCanvasSoon();
	}

	function move(index: number, to: number) {
		if (to < 0 || to >= rows.length || to === index) return;
		const before = rows.slice();
		const next = rows.slice();
		const [moved] = next.splice(index, 1);
		next.splice(to, 0, moved);
		rows = next;
		saveOrder(next, before);
	}

	// Drag a card by its handle; it moves as you drag over the others and the
	// order is saved when you let go.
	let dragFrom = $state<number | null>(null);
	let dragStart: Row[] = [];

	function onDragStart(e: DragEvent, i: number) {
		dragFrom = i;
		dragStart = rows.slice();
		e.dataTransfer?.setData('text/plain', String(i));
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
	}

	function onDragOver(e: DragEvent, i: number) {
		if (dragFrom === null) return;
		e.preventDefault();
		if (i === dragFrom) return;
		const next = rows.slice();
		const [moved] = next.splice(dragFrom, 1);
		next.splice(i, 0, moved);
		rows = next;
		dragFrom = i;
	}

	function onDragEnd() {
		if (dragFrom === null) return;
		dragFrom = null;
		const changed = rows.some((r, i) => r.item.faqItemId !== dragStart[i]?.item.faqItemId);
		if (changed) saveOrder(rows, dragStart);
	}

	async function pushNow() {
		pushing = true;
		pushError = '';
		const { data, error } = await api.POST('/api/help/admin/faq/canvas/push');
		pushing = false;
		if (error || !data) {
			pushError = errorText(error) ?? 'Could not update the canvas';
			return;
		}
		canvas = data;
	}

	const when = (d: unknown) =>
		d ? new Date(d as string).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';

	const inputClass =
		'w-full rounded-lg border border-ds-border bg-ds-surface px-3 py-2 text-sm text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none';
</script>

<div class="p-6">
	<div class="mx-auto max-w-3xl space-y-5">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<h1 class="text-2xl font-semibold text-ds-text">FAQ</h1>
				<p class="mt-1 text-sm text-ds-text-secondary">
					Shows on the landing page and in the dashboard's faq window, in this order. Answers can use
					<code>[links](https://…)</code>, <code>**bold**</code> and line breaks.
				</p>
			</div>
			{#if !loading && !adding}
				<Button variant="approve" onclick={() => ((adding = true), (addError = ''))}>+ Add question</Button>
			{/if}
		</div>

		<!-- where the FAQ is copied to -->
		{#if canvas}
			<div class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-ds-border bg-ds-surface px-4 py-3 text-sm">
				{#if canvas.canvasId}
					<span class="text-ds-text">
						Copied to the
						<a class="underline" href={SLACK_DOCS + canvas.canvasId} target="_blank" rel="noopener noreferrer">Slack FAQ canvas</a>
						automatically.
					</span>
					<span class="text-xs text-ds-text-secondary">
						{#if canvas.pending}
							Updating the canvas…
						{:else if canvas.lastError}
							<span class="text-ds-red">Last update failed: {canvas.lastError}</span>
						{:else if canvas.lastPushedAt}
							Canvas updated {when(canvas.lastPushedAt)}
						{:else if canvas.lastCheckedAt}
							Canvas is up to date
						{/if}
					</span>
					<span class="ml-auto flex items-center gap-2">
						{#if pushError}<span class="text-xs text-ds-red">{pushError}</span>{/if}
						<Button onclick={pushNow} disabled={pushing}>{pushing ? 'Updating…' : 'Update canvas now'}</Button>
					</span>
				{:else}
					<span class="text-ds-text-secondary">Not copied to Slack (SLACK_FAQ_CANVAS_ID isn't set).</span>
				{/if}
			</div>
		{/if}

		<!-- who else can edit the FAQ (admins only) -->
		{#if hasRole($currentUser?.roles, 'admin')}
			<FaqCollaborators />
		{/if}

		{#if adding}
			<section class="space-y-2 rounded-lg border-2 border-ds-green/60 bg-ds-surface p-4">
				<h2 class="text-base font-semibold text-ds-text">New question <span class="text-xs font-normal text-ds-text-secondary">(goes at the top; drag it anywhere after)</span></h2>
				<TextField aria-label="New question" placeholder="Question" bind:value={addForm.question} />
				<textarea aria-label="New answer" rows="3" placeholder="Answer" bind:value={addForm.answer} class={inputClass}></textarea>
				<div class="flex flex-wrap items-center justify-end gap-2">
					{#if addError}<span class="mr-auto text-sm text-ds-red">{addError}</span>{/if}
					<Button variant="ghost" onclick={() => ((adding = false), (addForm = { question: '', answer: '' }))}>Cancel</Button>
					<Button variant="approve" onclick={add} disabled={addSaving || !addForm.question.trim() || !addForm.answer.trim()}>
						{addSaving ? 'Adding…' : 'Add question'}
					</Button>
				</div>
			</section>
		{/if}

		{#if loading}
			<p class="text-sm text-ds-text-secondary">Loading...</p>
		{:else if loadError}
			<p class="text-sm text-ds-red">{loadError}</p>
		{:else}
			{#if orderError}
				<p class="text-sm text-ds-red">{orderError}</p>
			{/if}

			{#if rows.length === 0}
				<p class="text-sm text-ds-text-secondary">No questions yet. Players see "we'll have this soon".</p>
			{:else}
				<p class="text-xs text-ds-text-secondary">Drag ⠿ to reorder, or click a question to edit it.</p>
			{/if}

			<ol class="space-y-2">
				{#each rows as r, i (r.item.faqItemId)}
					<li
						class="rounded-lg border bg-ds-surface2 shadow-(--color-ds-shadow) transition-opacity {dragFrom === i
							? 'border-ds-text-secondary opacity-60'
							: 'border-ds-border'} {r.item.isActive ? '' : 'opacity-70'}"
						ondragover={(e) => onDragOver(e, i)}
						ondrop={(e) => e.preventDefault()}
					>
						{#if r.draft}
							<div class="space-y-2 p-4">
								<TextField aria-label="Question" placeholder="Question" bind:value={r.draft.question} />
								<textarea aria-label="Answer" rows="4" placeholder="Answer" bind:value={r.draft.answer} class={inputClass}></textarea>
								<div class="flex flex-wrap items-center gap-2">
									<label class="flex items-center gap-2 text-sm text-ds-text-secondary">
										<Checkbox bind:checked={r.draft.isActive} /> Shown to players
									</label>
									<div class="ml-auto flex flex-wrap items-center gap-2">
										{#if r.error}<span class="text-sm text-ds-red">{r.error}</span>{/if}
										{#if r.confirmingDelete}
											<Button variant="reject" onclick={() => remove(r)} disabled={r.saving}>Confirm delete</Button>
											<Button variant="ghost" onclick={() => (r.confirmingDelete = false)}>Keep</Button>
										{:else}
											<Button variant="ghost" onclick={() => (r.confirmingDelete = true)}>Delete</Button>
										{/if}
										<Button variant="ghost" onclick={() => (r.draft = null)}>Cancel</Button>
										<Button
											variant="approve"
											onclick={() => save(r)}
											disabled={r.saving || !r.draft.question.trim() || !r.draft.answer.trim()}
										>
											{r.saving ? 'Saving…' : 'Save'}
										</Button>
									</div>
								</div>
							</div>
						{:else}
							<div class="flex items-start gap-2 p-3">
								<span
									class="cursor-grab select-none px-1 pt-0.5 text-lg leading-none text-ds-text-secondary active:cursor-grabbing"
									draggable="true"
									role="button"
									tabindex="-1"
									aria-label="Drag to reorder"
									ondragstart={(e) => onDragStart(e, i)}
									ondragend={onDragEnd}>⠿</span
								>
								<button type="button" class="min-w-0 flex-1 cursor-pointer text-left" onclick={() => edit(r)}>
									<span class="flex flex-wrap items-center gap-2">
										<span class="text-xs text-ds-text-secondary">{i + 1}.</span>
										<span class="font-semibold text-ds-text">{r.item.question}</span>
										{#if !r.item.isActive}
											<span class="rounded bg-red-600/20 px-1.5 py-0.5 text-xs text-red-700 dark:text-red-300">Hidden</span>
										{/if}
									</span>
									<span class="mt-0.5 line-clamp-2 block text-sm text-ds-text-secondary">{r.item.answer}</span>
								</button>
								<div class="flex shrink-0 items-center gap-1">
									<Button variant="ghost" onclick={() => toggleShown(r)} disabled={r.saving} aria-label={r.item.isActive ? 'Hide from players' : 'Show to players'}>
										{r.item.isActive ? 'Hide' : 'Show'}
									</Button>
									<Button variant="ghost" onclick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move up">↑</Button>
									<Button variant="ghost" onclick={() => move(i, i + 1)} disabled={i === rows.length - 1} aria-label="Move down">↓</Button>
								</div>
							</div>
							{#if r.error}<p class="px-4 pb-2 text-sm text-ds-red">{r.error}</p>{/if}
						{/if}
					</li>
				{/each}
			</ol>
		{/if}
	</div>
</div>
