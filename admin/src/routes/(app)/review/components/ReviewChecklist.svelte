<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { Skeleton } from '#lib/components/index.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { checkUrl } from '../url-check';

	interface Props {
		submissionId: number;
		checkedItems: number[];
		playableUrl?: string | null;
		repoUrl?: string | null;
		loading?: boolean;
		readOnly?: boolean;
	}

	let {
		submissionId,
		checkedItems = $bindable([]),
		playableUrl = null,
		repoUrl = null,
		loading = false,
		readOnly = false,
	}: Props = $props();

	const CHECKLIST_ITEMS = [
		'README exists with setup/run instructions',
		'Playable URL works without building from source',
		'Code repo is public and accessible',
		'Code is original (not AI slop, tutorial clone, or plagiarism)',
		'Commits show incremental progress matching claimed hours',
		'Hours are proportional to project scope and complexity',
		'Screenshot accurately represents the project',
	];

	let checkedCount = $derived(checkedItems.length);
	let saveError = $state<string | null>(null);
	let playableStatus = $state<number | null>(null);
	let playableChecking = $state(false);
	let repoStatus = $state<number | null>(null);
	let repoChecking = $state(false);

	$effect(() => {
		const url = playableUrl;
		playableStatus = null;
		playableChecking = false;
		if (!url) return;

		let cancelled = false;
		playableChecking = true;
		void checkUrl(url).then((result) => {
			if (!cancelled) playableStatus = result?.status ?? null;
		}).finally(() => {
			if (!cancelled) playableChecking = false;
		});
		return () => { cancelled = true; };
	});

	$effect(() => {
		const url = repoUrl;
		repoStatus = null;
		repoChecking = false;
		if (!url) return;

		let cancelled = false;
		repoChecking = true;
		void checkUrl(url, 'repo').then((result) => {
			if (!cancelled) repoStatus = result?.status ?? null;
		}).finally(() => {
			if (!cancelled) repoChecking = false;
		});
		return () => { cancelled = true; };
	});

	function statusLabel(status: number | null, checking: boolean): string {
		if (checking) return 'Checking…';
		if (status === 200) return 'HTTP 200';
		if (status === null || status === 0) return 'Unverified';
		return 'Not 200';
	}

	function statusClass(status: number | null, checking: boolean): string {
		if (status === 200) return 'text-rv-green bg-rv-green/10';
		if (checking || status === null || status === 0) return 'text-rv-dim bg-rv-surface2';
		return 'text-rv-red bg-rv-red/10';
	}

	function toggleItem(index: number) {
		if (readOnly) return;
		if (checkedItems.includes(index)) {
			checkedItems = checkedItems.filter((i) => i !== index);
		} else {
			checkedItems = [...checkedItems, index];
		}

		saveError = null;
		api.PUT('/api/reviewer/submissions/{id}/checklist', {
			params: { path: { id: submissionId } },
			body: { checkedItems },
		}).then(({ error }) => {
			if (error) {
				saveError = errorMessage(error, 'Failed to save');
				setTimeout(() => (saveError = null), 4000);
			}
		}).catch((error) => {
			saveError = errorMessage(error, 'Failed to save');
			setTimeout(() => (saveError = null), 4000);
		});
	}
</script>

<div class="shrink-0 grow-0 basis-auto border-t border-rv-border px-4 py-3.5">
	<div class="flex items-center justify-between text-[11px] uppercase tracking-[0.8px] text-rv-dim font-semibold mb-2.5">
		Review Checklist
		<span class="flex items-center gap-2">
			{#if saveError}
				<span class="text-[11px] text-rv-red normal-case tracking-normal max-w-[160px] truncate" title={saveError}>{saveError}</span>
			{/if}
			<span class="text-[11px] font-normal text-rv-dim font-mono">{checkedCount}/{CHECKLIST_ITEMS.length}</span>
		</span>
	</div>

	{#if loading}
		{#each CHECKLIST_ITEMS as _}
			<div class="flex items-start gap-2 py-1.25">
				<Skeleton class="h-4 w-4 shrink-0 mt-px" />
				<Skeleton class="h-3 flex-1 mt-1" />
			</div>
		{/each}
	{:else}
		{#each CHECKLIST_ITEMS as item, index}
			<button
				class="flex items-start gap-2 py-1.25 select-none bg-transparent border-none w-full text-left font-[inherit] {readOnly ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:opacity-85'}"
				onclick={() => toggleItem(index)}
				disabled={readOnly}
			>
				<input
					type="checkbox"
					checked={checkedItems.includes(index)}
					tabindex={-1}
					class="appearance-none w-4 h-4 border-[1.5px] border-rv-border rounded-[3px] bg-rv-bg cursor-pointer shrink-0 mt-px relative transition-all duration-150 pointer-events-none checked:bg-rv-green checked:border-rv-green checked:after:content-['✓'] checked:after:absolute checked:after:-top-px checked:after:left-0.5 checked:after:text-[11px] checked:after:text-white checked:after:font-bold"
				/>
				<span class="flex-1 text-[13px] leading-[1.4] {checkedItems.includes(index) ? 'text-rv-dim line-through' : 'text-rv-text'}">{item}</span>
				{#if index === 1 && playableUrl}
					<span class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold {statusClass(playableStatus, playableChecking)}" title="Status is safely checked through the isolated URL-check service; only the 200 status bucket is treated as passing.">{statusLabel(playableStatus, playableChecking)}</span>
				{:else if index === 2 && repoUrl}
					<span class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold {statusClass(repoStatus, repoChecking)}" title="Repository access is safely checked through the isolated URL-check service; only the 200 status bucket is treated as passing.">{statusLabel(repoStatus, repoChecking)}</span>
				{/if}
			</button>
		{/each}
	{/if}
</div>
