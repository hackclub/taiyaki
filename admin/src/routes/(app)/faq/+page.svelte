<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import { Button } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { currentUser } from '#lib/auth.ts';
	import { hasRole } from '#lib/roles.ts';
	import FaqCollaborators from './FaqCollaborators.svelte';

	type Doc = components['schemas']['FaqDocResponse'];

	const SLACK_DOCS = 'https://hackclub.enterprise.slack.com/docs/T0266FRGM/';
	const REFRESH_MS = 20_000;

	let loadError = $state('');
	let canvas = $state<Doc['canvas'] | null>(null);
	// `text` is the box; `saved` is the FAQ it was opened with. `newer` is set
	// when the FAQ changed elsewhere (often on the canvas) under unsaved edits.
	let text = $state('');
	let saved = $state('');
	let newer = $state<string | null>(null);
	let busy = $state(false);
	let error = $state('');
	let justSaved = $state(false);

	const dirty = $derived(text !== saved);

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) => (e as { error?: string })?.error;

	/** Takes the server's FAQ, without touching edits that aren't saved yet. */
	function show(doc: Doc) {
		canvas = doc.canvas;
		if (text === saved || text === doc.text) {
			text = saved = doc.text;
			newer = null;
		} else {
			newer = doc.text === saved ? null : doc.text;
		}
	}

	async function load() {
		const { data } = await api.GET('/api/help/admin/faq');
		// a save or sync that started meanwhile has newer text than this
		if (data && !busy) show(data);
		return !!data;
	}

	onMount(() => {
		load().then((ok) => {
			if (!ok) loadError = 'Could not load the FAQ.';
		});
		const timer = setInterval(() => {
			if (!busy && !document.hidden) load().then((ok) => ok && (loadError = ''));
		}, REFRESH_MS);
		return () => clearInterval(timer);
	});

	beforeNavigate((nav) => {
		if (!dirty) return;
		if (nav.willUnload || !confirm('Leave without saving your FAQ changes?')) nav.cancel();
	});

	async function save() {
		busy = true;
		error = '';
		justSaved = false;
		const sent = text;
		const { data, error: e, response } = await api.PUT('/api/help/admin/faq', {
			body: { text: sent, baseText: saved },
		});
		busy = false;
		if (data) {
			// keep anything typed while it was saving
			if (text === sent) text = data.text;
			saved = data.text;
			newer = null;
			canvas = data.canvas;
			justSaved = true;
			return;
		}
		if (response.status === 409) await load();
		else error = errorText(e) ?? 'Could not save';
	}

	async function sync(keep?: 'website' | 'canvas') {
		busy = true;
		error = '';
		justSaved = false;
		const { data, error: e } = await api.POST('/api/help/admin/faq/sync', { body: { keep } });
		busy = false;
		if (data) show(data);
		else error = errorText(e) ?? 'Could not sync';
	}

	function takeNewer() {
		if (newer === null) return;
		text = saved = newer;
		newer = null;
	}

	/** Saves over the newer version: its text becomes what the box was "opened" with. */
	function saveOverNewer() {
		if (newer === null) return;
		saved = newer;
		save();
	}

	const when = (d: unknown) =>
		d ? new Date(d as string).toLocaleTimeString(undefined, { timeStyle: 'short' }) : '';
</script>

<div class="p-6">
	<div class="mx-auto max-w-3xl space-y-5">
		<div>
			<h1 class="text-2xl font-semibold text-ds-text">FAQ</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Shows on the landing page and in the dashboard's faq window, in this order. Start each question with
				<code>&gt;</code> and a space, and put its answer underneath. Answers can use
				<code>[links](https://…)</code>, <code>**bold**</code>, <code>_italics_</code> and line breaks. Write
				<code>&gt; [hidden] Question</code> to keep one off the site and the canvas.
			</p>
		</div>

		{#if canvas}
			<div class="space-y-3 rounded-lg border border-ds-border bg-ds-surface px-4 py-3 text-sm">
				{#if canvas.canvasId}
					<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
						<span class="text-ds-text">
							Synced both ways with the
							<a class="underline" href={SLACK_DOCS + canvas.canvasId} target="_blank" rel="noopener noreferrer">Slack FAQ canvas</a>.
						</span>
						{#if canvas.lastSyncedAt && !canvas.lastError}
							<span class="text-xs text-ds-text-secondary">Last checked {when(canvas.lastSyncedAt)}</span>
						{/if}
						<span class="ml-auto"><Button onclick={() => sync()} disabled={busy}>Sync now</Button></span>
					</div>
					{#if canvas.conflictText !== null}
						<p class="text-ds-red">
							The website and the canvas were both edited, so neither was changed. Pick the one to keep; it
							replaces the other.
						</p>
						<details>
							<summary class="cursor-pointer text-ds-text">See the canvas's version</summary>
							<pre class="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded border border-ds-border bg-ds-surface2 p-3 text-xs text-ds-text">{canvas.conflictText}</pre>
						</details>
						<div class="flex flex-wrap gap-2">
							<Button onclick={() => sync('website')} disabled={busy || dirty}>Keep the website's</Button>
							<Button onclick={() => sync('canvas')} disabled={busy || dirty}>Keep the canvas's</Button>
							{#if dirty}<span class="self-center text-xs text-ds-text-secondary">Save or undo your changes first.</span>{/if}
						</div>
					{:else if canvas.lastError}
						<p class="text-ds-red">Not synced: {canvas.lastError}</p>
					{/if}
				{:else}
					<span class="text-ds-text-secondary">Not synced with Slack (SLACK_FAQ_CANVAS_ID isn't set).</span>
				{/if}
			</div>
		{/if}

		<!-- who else can edit the FAQ (admins only) -->
		{#if hasRole($currentUser?.roles, 'admin')}
			<FaqCollaborators />
		{/if}

		{#if loadError}
			<p class="text-sm text-ds-red">{loadError}</p>
		{:else if !canvas}
			<p class="text-sm text-ds-text-secondary">Loading...</p>
		{:else}
			{#if newer !== null}
				<div class="space-y-3 rounded-lg border-2 border-ds-red/60 bg-ds-surface p-4 text-sm">
					<p class="text-ds-text">
						The FAQ was changed somewhere else while you were editing. Your changes aren't saved yet.
					</p>
					<details>
						<summary class="cursor-pointer text-ds-text">See the newer version</summary>
						<pre class="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap rounded border border-ds-border bg-ds-surface2 p-3 text-xs text-ds-text">{newer}</pre>
					</details>
					<div class="flex flex-wrap gap-2">
						<Button onclick={takeNewer} disabled={busy}>Drop mine, load the newer one</Button>
						<Button variant="reject" onclick={saveOverNewer} disabled={busy}>Save mine over it</Button>
					</div>
				</div>
			{/if}

			<textarea
				aria-label="FAQ"
				rows="28"
				bind:value={text}
				oninput={() => (justSaved = false)}
				placeholder={'> When is the event?\nJanuary 28 to February 1.\n\n> Next question\nIts answer'}
				class="w-full rounded-lg border border-ds-border bg-ds-surface px-3 py-2 text-sm leading-relaxed text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none"
			></textarea>

			<div class="flex flex-wrap items-center justify-end gap-2">
				<span class="mr-auto text-sm" role="status">
					{#if error}
						<span class="text-ds-red">{error}</span>
					{:else if dirty}
						<span class="text-ds-text-secondary">Unsaved changes</span>
					{:else if justSaved}
						<span class="text-ds-text-secondary">Saved</span>
					{/if}
				</span>
				{#if dirty}
					<Button variant="ghost" onclick={() => ((text = saved), (error = ''))} disabled={busy}>Undo changes</Button>
				{/if}
				<Button variant="approve" onclick={save} disabled={busy || !dirty || newer !== null}>
					{busy ? 'Working…' : 'Save'}
				</Button>
			</div>
		{/if}
	</div>
</div>
