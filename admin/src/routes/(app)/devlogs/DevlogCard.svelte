<script lang="ts">
	import { resolve } from '$app/paths';
	import { ExternalLink, Filter } from 'lucide-svelte';
	import type { components } from '#lib/api/index.ts';
	import { renderMarkdown } from '#lib/markdown.ts';

	type Devlog = components['schemas']['AdminDevlogItem'];

	type Props = {
		devlog: Devlog;
		onFilterUser: (userId: number, label: string) => void;
		onFilterProject: (projectId: number, label: string) => void;
	};

	let { devlog, onFilterUser, onFilterProject }: Props = $props();

	const author = $derived(devlog.author);
	const project = $derived(devlog.project);
	const fullName = $derived(`${author.firstName} ${author.lastName}`.trim());
	const authorName = $derived(author.displayName || fullName || `User #${author.userId}`);
	const html = $derived(renderMarkdown(devlog.content));

	// The public project page opens at the first submission and 404s for
	// deleted or fraud-failed projects, same rule as DevlogsService.listPublic.
	const hasPublicPage = $derived(
		project.submissionCount > 0 && !project.deletedAt && project.joeFraudPassed !== false,
	);

	type Badge = { label: string; tone: 'red' | 'amber' | 'green' | 'neutral'; title?: string };
	const badges = $derived.by<Badge[]>(() => {
		const out: Badge[] = [];
		if (devlog.deletedAt) {
			out.push({ label: 'Deleted', tone: 'red', title: `Deleted ${fmtDateTime(devlog.deletedAt)}` });
		}
		if (project.deletedAt) out.push({ label: 'Project deleted', tone: 'red' });
		if (project.joeFraudPassed === false) {
			out.push({ label: 'Fraud failed', tone: 'red', title: 'Hidden from explore' });
		}
		if (project.permReject) out.push({ label: 'Perm rejected', tone: 'red' });
		if (author.banned) out.push({ label: 'Author banned', tone: 'red', title: 'Hidden from explore' });
		if (project.shipped) out.push({ label: 'Shipped', tone: 'green' });
		else if (project.submissionCount > 0) out.push({ label: 'Submitted', tone: 'amber' });
		else out.push({ label: 'Draft', tone: 'neutral', title: 'No submission yet, so no public page' });
		return out;
	});

	const toneClass: Record<Badge['tone'], string> = {
		red: 'border-ds-red/40 bg-ds-red-bg text-ds-red',
		amber: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400',
		green: 'border-ds-green/40 bg-ds-green-bg text-ds-green',
		neutral: 'border-ds-border bg-ds-surface2 text-ds-text-secondary',
	};

	function fmtDateTime(value: string): string {
		const d = new Date(value);
		return d.toLocaleString(undefined, {
			month: 'short',
			day: 'numeric',
			year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	function fmtHours(h: number): string {
		return `${h.toFixed(h >= 10 ? 0 : 1)}h`;
	}

	// Long posts start clamped; only offer the toggle when something is cut off.
	let expanded = $state(false);
	let overflowing = $state(false);

	function measureOverflow(node: HTMLDivElement) {
		void html; // re-measure when the content changes
		const check = () => {
			if (!expanded) overflowing = node.scrollHeight > node.clientHeight + 4;
		};
		check();
		// Images inside the markdown can finish loading after the first check.
		node.addEventListener('load', check, true);
		return () => node.removeEventListener('load', check, true);
	}
</script>

<article
	class="rounded-lg border bg-ds-surface p-4 shadow-sm {devlog.deletedAt || project.deletedAt
		? 'border-dashed border-ds-red/40 opacity-80'
		: 'border-ds-border'}"
>
	<header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
		<div class="flex min-w-0 items-start gap-2.5">
			{#if author.avatarUrl}
				<img src={author.avatarUrl} alt="" class="size-8 shrink-0 rounded-full bg-ds-surface2" loading="lazy" />
			{:else}
				<div class="flex size-8 shrink-0 items-center justify-center rounded-full bg-ds-border text-xs font-semibold text-ds-surface">
					{authorName.charAt(0).toUpperCase()}
				</div>
			{/if}
			<div class="min-w-0">
				<div class="flex flex-wrap items-baseline gap-x-1.5 text-sm">
					<a
						href={resolve(`users?q=${encodeURIComponent(author.email)}`)}
						class="font-semibold text-ds-text hover:underline"
					>
						{authorName}
					</a>
					{#if author.displayName && fullName}
						<span class="text-xs text-ds-text-secondary">{fullName}</span>
					{/if}
					<span class="text-xs text-ds-text-tertiary">· {author.email} · #{author.userId}</span>
				</div>
				<div class="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ds-text-secondary">
					<span>on</span>
					<a href={resolve(`projects/${project.projectId}`)} class="font-medium text-ds-text hover:underline">
						{project.projectTitle}
					</a>
					{#if hasPublicPage}
						<a
							href="/projects/{project.projectId}"
							target="_blank"
							rel="external noopener"
							class="text-ds-text-tertiary hover:text-ds-text"
							title="Public project page"
						>
							<ExternalLink size={12} />
						</a>
					{/if}
					{#if devlog.position}
						<span class="tabular-nums">· #{devlog.position} of {devlog.projectDevlogCount}</span>
					{/if}
					{#if devlog.hoursSincePrevious !== null}
						<span class="tabular-nums" title="Tracked Hackatime hours since the previous devlog">
							· {devlog.hoursSincePrevious < 0 ? '−' : '+'}{fmtHours(Math.abs(devlog.hoursSincePrevious))} since last
						</span>
					{/if}
					{#if devlog.hackatimeHours !== null}
						<span class="tabular-nums" title="Project's tracked hours when this was posted">
							· {fmtHours(devlog.hackatimeHours)} total
						</span>
					{/if}
				</div>
			</div>
		</div>

		<div class="flex shrink-0 flex-col items-end gap-1 text-xs">
			<time datetime={devlog.createdAt} class="text-ds-text-secondary" title={new Date(devlog.createdAt).toString()}>
				{fmtDateTime(devlog.createdAt)}
			</time>
			<span class="text-ds-text-tertiary tabular-nums">Devlog #{devlog.devlogId}</span>
		</div>
	</header>

	<div class="mt-2 flex flex-wrap items-center gap-1.5">
		{#each badges as b (b.label)}
			<span class="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide {toneClass[b.tone]}" title={b.title}>
				{b.label}
			</span>
		{/each}
		<span class="ml-auto flex gap-1">
			<button
				class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ds-text-tertiary hover:bg-ds-surface2 hover:text-ds-text"
				onclick={() => onFilterUser(author.userId, authorName)}
			>
				<Filter size={11} /> This author
			</button>
			<button
				class="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ds-text-tertiary hover:bg-ds-surface2 hover:text-ds-text"
				onclick={() => onFilterProject(project.projectId, project.projectTitle)}
			>
				<Filter size={11} /> This project
			</button>
		</span>
	</div>

	<div class="relative mt-3">
		<div
			{@attach measureOverflow}
			class="devlog-md text-sm leading-relaxed text-ds-text {expanded ? '' : 'max-h-48 overflow-hidden'}"
		>
			<!-- Player-written: renderMarkdown sanitizes with UNTRUSTED_MARKDOWN_PURIFY. -->
			{@html html}
		</div>
		{#if overflowing && !expanded}
			<div class="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-ds-surface to-transparent"></div>
		{/if}
	</div>
	{#if overflowing}
		<button class="mt-1 text-xs font-medium text-ds-link hover:underline" onclick={() => (expanded = !expanded)}>
			{expanded ? 'Show less' : 'Show more'}
		</button>
	{/if}

	{#if devlog.imageUrls.length > 0 || devlog.videoUrl}
		<div class="mt-3 flex flex-wrap gap-2">
			{#each devlog.imageUrls as url, i (i)}
				<a href={url} target="_blank" rel="external noopener" class="block overflow-hidden rounded-md border border-ds-border">
					<img src={url} alt="Screenshot {i + 1}" loading="lazy" class="h-32 w-auto max-w-64 object-cover" />
				</a>
			{/each}
			{#if devlog.videoUrl}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video src={devlog.videoUrl} controls preload="metadata" class="h-32 max-w-64 rounded-md border border-ds-border bg-black"></video>
			{/if}
		</div>
	{/if}
</article>

<style>
	.devlog-md :global(h1),
	.devlog-md :global(h2),
	.devlog-md :global(h3) {
		font-weight: 700;
		margin: 10px 0 4px;
	}
	.devlog-md :global(h1) {
		font-size: 18px;
	}
	.devlog-md :global(h2) {
		font-size: 16px;
	}
	.devlog-md :global(h3) {
		font-size: 14px;
	}
	.devlog-md :global(p) {
		margin-bottom: 8px;
	}
	.devlog-md :global(:first-child) {
		margin-top: 0;
	}
	.devlog-md :global(ul),
	.devlog-md :global(ol) {
		padding-left: 20px;
		margin-bottom: 8px;
	}
	.devlog-md :global(ul) {
		list-style: disc;
	}
	.devlog-md :global(ol) {
		list-style: decimal;
	}
	.devlog-md :global(code) {
		background: var(--color-ds-surface2);
		padding: 1px 5px;
		border-radius: 3px;
		font-family: monospace;
		font-size: 12px;
	}
	.devlog-md :global(pre) {
		background: var(--color-ds-surface2);
		border-radius: 6px;
		padding: 10px;
		margin-bottom: 8px;
		overflow-x: auto;
	}
	.devlog-md :global(pre code) {
		background: none;
		padding: 0;
	}
	.devlog-md :global(blockquote) {
		border-left: 3px solid var(--color-ds-border);
		padding-left: 10px;
		color: var(--color-ds-text-secondary);
	}
	.devlog-md :global(a) {
		color: var(--color-ds-link);
		text-decoration: underline;
	}
	.devlog-md :global(img) {
		max-width: 100%;
		max-height: 320px;
	}
</style>
