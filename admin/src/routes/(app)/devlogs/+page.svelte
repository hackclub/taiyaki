<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page as pageState } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { NotebookPen, X } from 'lucide-svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { Button, Card, Select, TextField } from '#lib/components/index.ts';
	import DailyChart from './DailyChart.svelte';
	import DevlogCard from './DevlogCard.svelte';

	type Stats = components['schemas']['AdminDevlogStatsResponse'];
	type Devlog = components['schemas']['AdminDevlogItem'];
	type Media = 'any' | 'images' | 'video' | 'none';
	type Status = 'live' | 'deleted' | 'all';
	type Sort = 'newest' | 'oldest';
	type IdFilter = { id: number; label: string } | null;

	const PAGE_SIZE = 25;
	const RANGES = [
		{ days: 7, label: '7 days' },
		{ days: 30, label: '30 days' },
		{ days: 0, label: 'All time' },
	];

	// ── Stats ────────────────────────────────────────────────────────────
	let days = $state(0);
	let stats = $state<Stats | null>(null);
	let statsLoading = $state(true);
	let statsError = $state<string | null>(null);

	let statsSequence = 0;
	async function loadStats() {
		const seq = ++statsSequence;
		statsLoading = true;
		statsError = null;
		const { data, error } = await api.GET('/api/admin/devlogs/stats', {
			params: { query: { days } },
		});
		if (seq !== statsSequence) return;
		if (error || !data) statsError = 'Failed to load devlog stats';
		else stats = data;
		statsLoading = false;
	}

	function setRange(next: number) {
		if (next === days) return;
		days = next;
		loadStats();
	}

	// ── List ─────────────────────────────────────────────────────────────
	let search = $state('');
	let appliedSearch = $state('');
	let media = $state<Media>('any');
	let status = $state<Status>('live');
	let sort = $state<Sort>('newest');
	let userFilter = $state<IdFilter>(null);
	let projectFilter = $state<IdFilter>(null);
	let page = $state(1);

	let items = $state<Devlog[]>([]);
	let total = $state(0);
	let listLoading = $state(true);
	let listLoaded = $state(false);
	let listError = $state<string | null>(null);
	let listTop = $state<HTMLElement | null>(null);

	const totalPages = $derived(Math.max(1, Math.ceil(total / PAGE_SIZE)));
	const hasFilters = $derived(
		!!appliedSearch.trim() || media !== 'any' || status !== 'live' || !!userFilter || !!projectFilter,
	);

	let listSequence = 0;
	async function loadList() {
		const seq = ++listSequence;
		listLoading = true;
		listError = null;
		syncUrl();
		const { data, error } = await api.GET('/api/admin/devlogs', {
			params: {
				query: {
					page,
					limit: PAGE_SIZE,
					q: appliedSearch.trim() || undefined,
					userId: userFilter?.id,
					projectId: projectFilter?.id,
					media,
					status,
					sort,
				},
			},
		});
		// A newer request (search keystroke, page change) superseded this one.
		if (seq !== listSequence) return;
		if (error || !data) {
			listError = 'Failed to load devlogs';
		} else {
			items = data.items;
			total = data.total;
			listLoaded = true;
			nameFilterChips(data.items[0]);
		}
		listLoading = false;
	}

	// Filters opened from the URL only know the ID; once a page loads, swap
	// "User #12"-style chip labels for the real name or title.
	function nameFilterChips(first: Devlog | undefined) {
		if (!first) return;
		const user = userFilter;
		if (user && user.label === `User #${user.id}` && first.author.userId === user.id) {
			const { displayName, firstName, lastName } = first.author;
			userFilter = { id: user.id, label: displayName || `${firstName} ${lastName}`.trim() };
		}
		const project = projectFilter;
		if (project && project.label === `Project #${project.id}` && first.project.projectId === project.id) {
			projectFilter = { id: project.id, label: first.project.projectTitle };
		}
	}

	function reload() {
		page = 1;
		loadList();
	}

	function goToPage(next: number) {
		page = Math.min(Math.max(1, next), totalPages);
		loadList();
		listTop?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function filterUser(id: number, label: string) {
		userFilter = { id, label };
		reload();
		await tick();
		listTop?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function filterProject(id: number, label: string) {
		projectFilter = { id, label };
		reload();
		await tick();
		listTop?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	function clearFilters() {
		search = '';
		appliedSearch = '';
		media = 'any';
		status = 'live';
		userFilter = null;
		projectFilter = null;
		reload();
	}

	// Debounced server-side search: wait for typing to settle, then reload
	// from page 1. The cleanup cancels the pending timer on each keystroke.
	$effect(() => {
		const q = search;
		if (q === appliedSearch) return;
		const timer = setTimeout(() => {
			appliedSearch = q;
			reload();
		}, 300);
		return () => clearTimeout(timer);
	});

	// Filters live in the URL so a reload or the back button keeps them, and
	// other pages can link to ?userId= / ?projectId=.
	let mounted = false;
	function syncUrl() {
		if (!mounted) return;
		const url = new URL(pageState.url.href);
		const set = (key: string, value: string | number | undefined | null, fallback?: string) => {
			if (value === undefined || value === null || value === '' || String(value) === fallback) {
				url.searchParams.delete(key);
			} else {
				url.searchParams.set(key, String(value));
			}
		};
		set('q', appliedSearch.trim());
		set('userId', userFilter?.id);
		set('projectId', projectFilter?.id);
		set('media', media, 'any');
		set('status', status, 'live');
		set('sort', sort, 'newest');
		set('page', page, '1');
		if (url.search !== pageState.url.search) replaceState(url, {});
	}

	function readUrl() {
		const params = pageState.url.searchParams;
		const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
			const v = params.get(key);
			return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
		};
		const id = (key: string) => {
			const n = Number(params.get(key));
			return Number.isInteger(n) && n > 0 ? n : null;
		};
		search = appliedSearch = params.get('q') ?? '';
		media = pick('media', ['any', 'images', 'video', 'none'] as const, 'any');
		status = pick('status', ['live', 'deleted', 'all'] as const, 'live');
		sort = pick('sort', ['newest', 'oldest'] as const, 'newest');
		const userId = id('userId');
		const projectId = id('projectId');
		userFilter = userId ? { id: userId, label: `User #${userId}` } : null;
		projectFilter = projectId ? { id: projectId, label: `Project #${projectId}` } : null;
		page = id('page') ?? 1;
	}

	// ── Formatting ───────────────────────────────────────────────────────
	function pct(part: number, whole: number): string {
		if (!whole) return '—';
		return `${Math.round((part / whole) * 100)}%`;
	}

	function num(value: number | null | undefined, digits = 0): string {
		if (value === null || value === undefined) return '—';
		return value.toLocaleString(undefined, { maximumFractionDigits: digits });
	}

	function fmtDate(value: string): string {
		return new Date(value).toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	onMount(() => {
		readUrl();
		mounted = true;
		loadStats();
		loadList();
	});
</script>

<svelte:head>
	<title>Devlogs · Taiyaki Admin</title>
</svelte:head>

{#snippet stat(label: string, value: string, sub?: string)}
	<Card class="p-4">
		<p class="text-xs uppercase tracking-wide text-ds-text-secondary">{label}</p>
		<p class="mt-1 text-2xl font-bold tabular-nums text-ds-text">{value}</p>
		{#if sub}
			<p class="mt-0.5 text-xs text-ds-text-tertiary">{sub}</p>
		{/if}
	</Card>
{/snippet}

<div class="space-y-4 p-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="flex items-center gap-2 text-xl font-bold text-ds-text">
				<NotebookPen size={20} />
				Devlogs
			</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Every progress post players have written, with who's posting and how often. Stats count live
				devlogs: not deleted, on a project that isn't deleted.
			</p>
		</div>
		<div class="flex rounded-lg border border-ds-border bg-ds-surface p-0.5 text-sm">
			{#each RANGES as r (r.days)}
				<button
					class="rounded-md px-3 py-1 {days === r.days
						? 'bg-ds-surface2 font-semibold text-ds-text'
						: 'text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => setRange(r.days)}
				>
					{r.label}
				</button>
			{/each}
		</div>
	</div>

	{#if statsError}
		<Card class="p-4 text-sm text-ds-red">{statsError}</Card>
	{:else if statsLoading && !stats}
		<Card class="p-8 text-center text-sm text-ds-text-secondary">Loading devlog stats…</Card>
	{:else if stats}
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 {statsLoading ? 'opacity-60' : ''}">
			{@render stat('Devlogs', num(stats.totalDevlogs), `${num(stats.last24h)} in the last 24 hours`)}
			{@render stat('Authors', num(stats.authorCount), `${num(stats.avgPerAuthor, 1)} devlogs each on average`)}
			{@render stat('Projects', num(stats.projectCount), `${num(stats.avgPerProject, 1)} devlogs each on average`)}
			{@render stat('Deleted', num(stats.deletedDevlogs), 'Posted in this window, since deleted (or their project was)')}
		</div>
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 {statsLoading ? 'opacity-60' : ''}">
			{@render stat(
				'With screenshots',
				pct(stats.withImages, stats.totalDevlogs),
				`${num(stats.withImages)} devlogs · ${num(stats.imageCount)} images`,
			)}
			{@render stat('With a clip', pct(stats.withVideo, stats.totalDevlogs), `${num(stats.withVideo)} devlogs`)}
			{@render stat('Text only', pct(stats.withoutMedia, stats.totalDevlogs), `${num(stats.withoutMedia)} devlogs`)}
			{@render stat(
				'Typical length',
				stats.medianWords === null ? '—' : `${num(stats.medianWords)} words`,
				`Median · average ${num(stats.avgWords)}`,
			)}
			{@render stat(
				'Between devlogs',
				stats.medianDaysBetween === null ? '—' : `${num(stats.medianDaysBetween, 1)} days`,
				stats.medianHoursBetween === null
					? 'Median, on the same project'
					: `Median · ${num(stats.medianHoursBetween, 1)}h tracked`,
			)}
			{@render stat(
				'Projects with one',
				pct(stats.coverage.withDevlog, stats.coverage.liveProjects),
				`${num(stats.coverage.withDevlog)} of ${num(stats.coverage.liveProjects)} · submitted: ${pct(stats.coverage.submittedWithDevlog, stats.coverage.submittedProjects)}`,
			)}
		</div>

		<Card class="p-4">
			<h2 class="mb-3 text-sm font-semibold text-ds-text">Devlogs posted</h2>
			<DailyChart days={stats.daily} />
		</Card>

		<div class="grid gap-4 xl:grid-cols-2">
			<Card class="p-4">
				<h2 class="mb-2 text-sm font-semibold text-ds-text">Most devlogs, by author</h2>
				{#if stats.topAuthors.length === 0}
					<p class="py-4 text-sm text-ds-text-secondary">Nobody yet.</p>
				{:else}
					<table class="w-full text-sm">
						<tbody>
							{#each stats.topAuthors as a, i (a.userId)}
								<tr
									class="cursor-pointer border-b border-ds-border-divider last:border-b-0 hover:bg-ds-surface2/50"
									onclick={() => filterUser(a.userId, a.displayName || a.fullName)}
								>
									<td class="w-6 py-1.5 pr-2 tabular-nums text-ds-text-tertiary">{i + 1}</td>
									<td class="py-1.5">
										<span class="flex items-center gap-2">
											{#if a.avatarUrl}
												<img src={a.avatarUrl} alt="" class="size-5 rounded-full bg-ds-surface2" loading="lazy" />
											{/if}
											<span class="font-medium text-ds-text">{a.displayName || a.fullName}</span>
											{#if a.displayName}
												<span class="truncate text-xs text-ds-text-tertiary">{a.fullName}</span>
											{/if}
										</span>
									</td>
									<td class="py-1.5 text-right font-medium tabular-nums">{a.count}</td>
									<td class="hidden py-1.5 pl-3 text-right text-xs text-ds-text-secondary sm:table-cell">
										{fmtDate(a.lastPostedAt)}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</Card>
			<Card class="p-4">
				<h2 class="mb-2 text-sm font-semibold text-ds-text">Most devlogs, by project</h2>
				{#if stats.topProjects.length === 0}
					<p class="py-4 text-sm text-ds-text-secondary">Nothing yet.</p>
				{:else}
					<table class="w-full text-sm">
						<tbody>
							{#each stats.topProjects as p, i (p.projectId)}
								<tr
									class="cursor-pointer border-b border-ds-border-divider last:border-b-0 hover:bg-ds-surface2/50"
									onclick={() => filterProject(p.projectId, p.projectTitle)}
								>
									<td class="w-6 py-1.5 pr-2 tabular-nums text-ds-text-tertiary">{i + 1}</td>
									<td class="py-1.5">
										<span class="font-medium text-ds-text">{p.projectTitle}</span>
										<span class="text-xs text-ds-text-tertiary">by {p.ownerName}</span>
									</td>
									<td class="py-1.5 text-right font-medium tabular-nums">{p.count}</td>
									<td class="hidden py-1.5 pl-3 text-right text-xs text-ds-text-secondary sm:table-cell">
										{fmtDate(p.lastPostedAt)}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</Card>
		</div>
	{/if}

	<!-- Every devlog -->
	<section bind:this={listTop} class="scroll-mt-4 space-y-3 pt-2">
		<div class="flex flex-wrap items-end justify-between gap-3">
			<h2 class="text-base font-semibold text-ds-text">
				All devlogs
				{#if listLoaded}
					<span class="ml-1 text-sm font-normal tabular-nums text-ds-text-secondary">{total.toLocaleString()}</span>
				{/if}
			</h2>
			<div class="flex flex-wrap items-center gap-2">
				<div class="w-full sm:w-72">
					<TextField placeholder="Search text, project, author, email, ID…" bind:value={search} />
				</div>
				<Select bind:value={media} onchange={reload} aria-label="Media">
					<option value="any">Any media</option>
					<option value="images">Has screenshots</option>
					<option value="video">Has a clip</option>
					<option value="none">Text only</option>
				</Select>
				<Select bind:value={status} onchange={reload} aria-label="Status">
					<option value="live">Live</option>
					<option value="deleted">Deleted</option>
					<option value="all">Live and deleted</option>
				</Select>
				<Select bind:value={sort} onchange={reload} aria-label="Sort">
					<option value="newest">Newest first</option>
					<option value="oldest">Oldest first</option>
				</Select>
			</div>
		</div>

		{#if userFilter || projectFilter || hasFilters}
			<div class="flex flex-wrap items-center gap-2 text-xs">
				{#if userFilter}
					<span class="flex items-center gap-1 rounded-full border border-ds-border bg-ds-surface2 py-0.5 pl-2.5 pr-1 text-ds-text">
						Author: {userFilter.label}
						<button
							class="rounded-full p-0.5 text-ds-text-secondary hover:bg-ds-surface hover:text-ds-text"
							onclick={() => {
								userFilter = null;
								reload();
							}}
							aria-label="Remove author filter"
						>
							<X size={12} />
						</button>
					</span>
				{/if}
				{#if projectFilter}
					<span class="flex items-center gap-1 rounded-full border border-ds-border bg-ds-surface2 py-0.5 pl-2.5 pr-1 text-ds-text">
						Project: {projectFilter.label}
						<button
							class="rounded-full p-0.5 text-ds-text-secondary hover:bg-ds-surface hover:text-ds-text"
							onclick={() => {
								projectFilter = null;
								reload();
							}}
							aria-label="Remove project filter"
						>
							<X size={12} />
						</button>
					</span>
				{/if}
				{#if hasFilters}
					<button class="text-ds-text-secondary hover:text-ds-text hover:underline" onclick={clearFilters}>
						Clear all
					</button>
				{/if}
			</div>
		{/if}

		{#if listError}
			<Card class="p-4 text-sm text-ds-red">{listError}</Card>
		{:else if !listLoaded}
			<Card class="p-8 text-center text-sm text-ds-text-secondary">Loading devlogs…</Card>
		{:else if items.length === 0}
			<Card class="p-8 text-center text-sm text-ds-text-secondary">
				{hasFilters ? 'No devlogs match these filters.' : 'No devlogs yet.'}
			</Card>
		{:else}
			<div class="space-y-3 {listLoading ? 'opacity-60' : ''}">
				{#each items as devlog (devlog.devlogId)}
					<DevlogCard {devlog} onFilterUser={filterUser} onFilterProject={filterProject} />
				{/each}
			</div>

			<div class="flex flex-wrap items-center justify-center gap-4 pt-2">
				<Button variant="default" onclick={() => goToPage(page - 1)} disabled={page <= 1 || listLoading}>
					Previous
				</Button>
				<span class="text-sm tabular-nums text-ds-text-secondary">
					{((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, total).toLocaleString()}
					of {total.toLocaleString()} · page {page} of {totalPages}
				</span>
				<Button variant="default" onclick={() => goToPage(page + 1)} disabled={page >= totalPages || listLoading}>
					Next
				</Button>
			</div>
		{/if}
	</section>
</div>
