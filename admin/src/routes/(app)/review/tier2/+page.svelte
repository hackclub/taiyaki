<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { api, type components } from '#lib/api/index.ts';
	import { ensureUser } from '#lib/auth.ts';
	import { canTier2 } from '#lib/roles.ts';
	import { timeAgo, waitingFor } from '../utils';

	type Tier2Item = components['schemas']['Tier2QueueItemResponse'];
	type SortKey = 'oldest' | 'hours' | 'trust';

	let items = $state<Tier2Item[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let refreshing = $state(false);
	let search = $state('');
	let sort = $state<SortKey>('oldest');
	// Superadmins may do tier 2 on ships they approved at tier 1; nobody else can.
	let isSuperadmin = $state(false);

	async function load() {
		const { data, error: err } = await api.GET('/api/reviewer/tier2-queue');
		if (err) {
			error = 'Failed to load the tier 2 queue.';
			return;
		}
		error = null;
		items = data ?? [];
	}

	onMount(async () => {
		// The backend already 403s; this just sends non-tier-2 users somewhere useful.
		const me = await ensureUser();
		if (me && !canTier2(me.roles)) {
			window.location.href = resolve('review');
			return;
		}
		isSuperadmin = !!me?.roles?.includes('superadmin');
		try {
			await load();
		} finally {
			loading = false;
		}
	});

	async function refresh() {
		refreshing = true;
		try {
			await load();
		} finally {
			refreshing = false;
		}
	}

	function hours(n: number | null | undefined): string {
		if (n == null) return '—';
		return `${Math.round(n * 100) / 100}h`;
	}

	function formatTypeName(type: string): string {
		return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
	}

	// Tint the wait pill warmer as the wait grows so stale ships stand out.
	function waitPillCls(dateStr: string): string {
		const h = (Date.now() - new Date(dateStr).getTime()) / 3_600_000;
		if (h >= 72) return 'bg-red-500/15 text-red-500 border-red-500/40';
		if (h >= 24) return 'bg-orange-500/15 text-orange-500 border-orange-500/40';
		return 'bg-rv-tag-bg text-rv-dim border-rv-border';
	}

	function matchesSearch(item: Tier2Item): boolean {
		const q = search.toLowerCase().trim();
		if (!q) return true;
		return (
			item.projectTitle.toLowerCase().includes(q) ||
			item.userName.toLowerCase().includes(q) ||
			(item.reviewerName?.toLowerCase().includes(q) ?? false) ||
			String(item.projectId) === q.replace(/^#/, '')
		);
	}

	function compare(a: Tier2Item, b: Tier2Item): number {
		if (sort === 'hours') return b.payout.newHoursThisShip - a.payout.newHoursThisShip;
		if (sort === 'trust') return (a.trustScore ?? Infinity) - (b.trustScore ?? Infinity);
		return new Date(a.waitingSince).getTime() - new Date(b.waitingSince).getTime();
	}

	function reviewHref(item: Tier2Item): string {
		return resolve(`review/${item.projectId}?submissionId=${item.submissionId}&from=tier2`);
	}

	let visible = $derived(items.filter(matchesSearch).sort(compare));
	let ready = $derived(visible.filter((i) => isSuperadmin || !i.reviewedByYou));
	let yours = $derived(visible.filter((i) => !isSuperadmin && i.reviewedByYou));

	let stats = $derived({
		waiting: items.length,
		toPay: items.reduce((sum, i) => sum + i.payout.newHoursThisShip, 0),
		heldBack: items.reduce((sum, i) => sum + i.payout.heldBackHours, 0),
		withWarnings: items.filter((i) => i.warnings.length > 0).length,
		oldest: items.reduce<string | null>(
			(old, i) => (old === null || i.waitingSince < old ? i.waitingSince : old),
			null,
		),
	});
</script>

{#snippet card(item: Tier2Item, mine: boolean)}
	<a
		href={reviewHref(item)}
		class="flex flex-col gap-2.5 p-4 bg-rv-surface border rounded-[10px] no-underline transition-all duration-150 hover:bg-rv-surface2 {mine
			? 'border-rv-border opacity-70 hover:opacity-100'
			: 'border-teal-500/40 hover:border-teal-500'}"
	>
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="text-[15px] font-semibold text-rv-text m-0 truncate">
					{item.projectTitle}
					<span class="text-[11px] font-normal text-rv-dim">#{item.projectId}</span>
				</p>
				<p class="text-[12px] text-rv-dim m-0 truncate">
					{item.userName}{#if item.reviewerName}
						{` · approved by ${item.reviewerName}`}{#if item.reviewedAt}
							<span title={new Date(item.reviewedAt).toLocaleString()}>{` ${timeAgo(item.reviewedAt)}`}</span>{/if}{/if}
				</p>
			</div>
			<span
				class="shrink-0 inline-flex items-center py-0.5 px-2 rounded-xl text-[12px] font-semibold border bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/40"
				title="Hours this ship adds to the balance if approved as is"
			>
				+{hours(item.payout.newHoursThisShip)}
			</span>
		</div>

		<div class="flex flex-wrap items-center gap-1.5">
			<span class="inline-block py-0.5 px-2 rounded-xl text-[11px] bg-rv-tag-bg text-rv-accent">{formatTypeName(item.projectType)}</span>
			{#if item.trustScore != null}
				<span
					class="inline-block py-0.5 px-2 rounded-xl text-[11px] border bg-rv-tag-bg text-rv-dim border-rv-border"
					title="Robert trust score"
				>
					Robert {item.trustScore}/10
				</span>
			{/if}
			<span
				class="inline-block py-0.5 px-2 rounded-xl text-[11px] border {waitPillCls(item.waitingSince)}"
				title="Waiting on tier 2 since {new Date(item.waitingSince).toLocaleString()}"
			>
				Waiting {waitingFor(item.waitingSince)}
			</span>
		</div>

		<div class="grid grid-cols-3 gap-x-3 gap-y-1.5 text-[12px] pt-2 border-t border-rv-border">
			<div>
				<span class="text-rv-dim text-[11px]">Hackatime</span>
				<p class="m-0 text-rv-text">{hours(item.hackatimeHours)}</p>
			</div>
			<div>
				<span class="text-rv-dim text-[11px]">Reviewer approved</span>
				<p class="m-0 text-rv-text">{hours(item.payout.reviewerApprovedHours)}</p>
			</div>
			<div>
				<span class="text-rv-dim text-[11px]">Already paid</span>
				<p class="m-0 text-rv-text">{hours(item.payout.priorPaidHours)}</p>
			</div>
			<div>
				<span class="text-rv-dim text-[11px]">Robert credited</span>
				<p class="m-0 text-rv-text">
					{hours(item.payout.creditedHours)}{#if item.payout.deflateHours}
						<span class="text-rv-dim" title="Robert's deflateHours">{` − ${hours(item.payout.deflateHours)}`}</span>{/if}
				</p>
			</div>
			<div>
				<span class="text-rv-dim text-[11px]">Payable</span>
				<p class="m-0 text-rv-text">{hours(item.payout.payableHours)}</p>
			</div>
			<div>
				<span class="text-rv-dim text-[11px]">Held back</span>
				<p class="m-0 {item.payout.heldBackHours > 0 ? 'text-amber-600 dark:text-amber-300' : 'text-rv-text'}">
					{hours(item.payout.heldBackHours)}
				</p>
			</div>
		</div>

		{#if item.warnings.length > 0}
			<div class="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[12px] leading-snug text-amber-700 dark:text-amber-300">
				{#each item.warnings as warning, i (i)}
					<p class="m-0">{warning}</p>
				{/each}
			</div>
		{/if}
	</a>
{/snippet}

<div class="flex flex-col h-screen overflow-hidden">
	<div class="flex items-center justify-between px-6 py-4 bg-rv-surface border-b border-rv-border shrink-0">
		<div class="flex items-center gap-3">
			<a href={resolve('review')} class="text-rv-dim hover:text-rv-text text-[13px] no-underline">
				← Back to review
			</a>
			<div class="font-bold text-[18px] text-rv-accent">
				TAIYAKI <span class="text-rv-text font-normal text-[13px] ml-2">Tier 2</span>
			</div>
		</div>
		<button
			class="py-1.5 px-3.5 rounded-md border border-rv-border bg-rv-surface2 text-rv-dim text-[12px] font-inherit cursor-pointer transition-all duration-150 hover:border-rv-accent hover:text-rv-text disabled:opacity-40 disabled:cursor-not-allowed"
			onclick={refresh}
			disabled={refreshing}
		>
			{refreshing ? 'Refreshing…' : 'Refresh'}
		</button>
	</div>

	<div class="overflow-y-auto flex-1">
		{#if loading}
			<p class="text-rv-dim p-6 text-sm">Loading the tier 2 queue…</p>
		{:else if error}
			<p class="text-red-500 p-6 text-sm">{error}</p>
		{:else}
			<section class="px-6 pt-6">
				<p class="text-[13px] text-rv-dim m-0 mb-4">
					Ships a reviewer approved and Robert passed. Nothing is paid until tier 2 approves, and it pays at most
					what Robert verified.
				</p>
				<div class="grid grid-cols-2 md:grid-cols-4 gap-3">
					<div class="p-4 bg-rv-surface border border-rv-border rounded-[10px]">
						<p class="text-[11px] uppercase tracking-wider text-rv-dim m-0">Waiting</p>
						<p class="text-[22px] font-semibold text-teal-600 m-0 mt-1">{stats.waiting}</p>
						<p class="text-[11px] text-rv-dim m-0 mt-0.5">{stats.withWarnings} with warnings</p>
					</div>
					<div class="p-4 bg-rv-surface border border-rv-border rounded-[10px]">
						<p class="text-[11px] uppercase tracking-wider text-rv-dim m-0">Hours to pay</p>
						<p class="text-[22px] font-semibold text-rv-text m-0 mt-1">{hours(stats.toPay)}</p>
						<p class="text-[11px] text-rv-dim m-0 mt-0.5">if every ship is approved as is</p>
					</div>
					<div class="p-4 bg-rv-surface border border-rv-border rounded-[10px]">
						<p class="text-[11px] uppercase tracking-wider text-rv-dim m-0">Held back</p>
						<p class="text-[22px] font-semibold text-rv-text m-0 mt-1">{hours(stats.heldBack)}</p>
						<p class="text-[11px] text-rv-dim m-0 mt-0.5">over what Robert verified</p>
					</div>
					<div class="p-4 bg-rv-surface border border-rv-border rounded-[10px]">
						<p class="text-[11px] uppercase tracking-wider text-rv-dim m-0">Longest wait</p>
						<p class="text-[22px] font-semibold text-rv-text m-0 mt-1">
							{stats.oldest ? waitingFor(stats.oldest) : '—'}
						</p>
					</div>
				</div>
			</section>

			<div class="px-6 pt-4 flex flex-wrap gap-2">
				<input
					type="text"
					class="flex-1 min-w-60 py-2.5 px-3.5 bg-rv-bg border border-rv-border rounded-lg text-rv-text text-sm font-inherit outline-none transition-all duration-150 placeholder:text-rv-dim focus:border-rv-accent"
					placeholder="Search by project, author, reviewer or #id…"
					bind:value={search}
				/>
				<select
					class="py-2.5 px-3 bg-rv-bg border border-rv-border rounded-lg text-rv-text text-sm font-inherit outline-none cursor-pointer focus:border-rv-accent"
					bind:value={sort}
					aria-label="Sort"
				>
					<option value="oldest">Waiting longest</option>
					<option value="hours">Most hours to pay</option>
					<option value="trust">Lowest Robert score</option>
				</select>
			</div>

			<section class="px-6 pt-6 pb-2">
				<h2 class="text-[13px] uppercase tracking-wider font-semibold mb-3 text-teal-600">
					Ready for tier 2
					<span class="text-teal-600/60 font-normal normal-case ml-1">({ready.length})</span>
				</h2>
				{#if ready.length === 0}
					<p class="text-rv-dim py-6 text-sm">
						{items.length === 0 ? 'Nothing is waiting on tier 2.' : 'Nothing here matches.'}
					</p>
				{:else}
					<div class="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3">
						{#each ready as item (item.submissionId)}
							{@render card(item, false)}
						{/each}
					</div>
				{/if}
			</section>

			{#if yours.length > 0}
				<hr class="border-none border-t border-rv-border mx-6 my-4" />
				<section class="px-6 py-2 pb-6">
					<h2 class="text-[13px] uppercase tracking-wider text-rv-dim font-semibold mb-1">
						You approved these at tier 1
						<span class="text-rv-text/60 font-normal normal-case ml-1">({yours.length})</span>
					</h2>
					<p class="text-[12px] text-rv-dim mt-0 mb-3">Someone else does their tier 2.</p>
					<div class="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3">
						{#each yours as item (item.submissionId)}
							{@render card(item, true)}
						{/each}
					</div>
				</section>
			{/if}
		{/if}
	</div>
</div>
