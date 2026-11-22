<script lang="ts" module>
	import type { components } from '#lib/api/index.ts';

	type Devlog = components['schemas']['ExploreDevlog'];
	type Project = components['schemas']['ExploreProject'];
	type Tab = 'devlogs' | 'projects';

	// Kept outside the component so opening a project (which swaps this window
	// out) and coming back keeps your tab and everything already loaded. A
	// page reload starts fresh.
	const view = $state({ tab: 'devlogs' as Tab });
	const feeds = $state({
		devlogs: { items: [] as Devlog[], cursor: null as number | null, done: false, loading: false, error: null as string | null, started: false },
		projects: { items: [] as Project[], cursor: null as number | null, done: false, loading: false, error: null as string | null, started: false },
	});
</script>

<script lang="ts">
	import { pushState } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import Markdown from './announcements/Markdown.svelte';
	import Avatar from './Avatar.svelte';
	import DevlogSocial from './DevlogSocial.svelte';

	// What everyone else is making: newest devlogs, or a tab to scroll through
	// projects instead. Every devlog shows, shipped or not; the projects tab
	// only lists shipped projects (an approved submission). Authors show by
	// Slack display name, else first name.
	const tab = $derived(view.tab);

	// Opens someone's project in a window over explore, so closing it (or
	// back) comes back here with the feed where you left it. The href still
	// works for a new tab.
	function openProject(e: MouseEvent, projectId: number) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', { window: 'view-project', projectId });
	}

	async function loadMore(which: Tab) {
		const feed = feeds[which];
		if (feed.loading || feed.done) return;
		feed.loading = true;
		feed.error = null;
		feed.started = true;
		const query = feed.cursor ? { cursor: feed.cursor } : {};
		const { data, error } =
			which === 'devlogs'
				? await api.GET('/api/explore/devlogs', { params: { query } })
				: await api.GET('/api/explore/projects', { params: { query } });
		if (error || !data) {
			feed.error = "Couldn't load more. Try again in a moment.";
		} else {
			// both feeds share the page shape; the casts just pick the item type
			(feed.items as (Devlog | Project)[]).push(...(data.items as (Devlog | Project)[]));
			feed.cursor = data.nextCursor ?? null;
			feed.done = data.nextCursor == null;
		}
		feed.loading = false;
	}

	$effect(() => {
		if (!feeds[tab].started) loadMore(tab);
	});

	// Loads the next page when the bottom of the list scrolls into view. The
	// button below does the same thing by hand.
	function autoLoad(node: HTMLElement, which: Tab) {
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) loadMore(which);
			},
			{ rootMargin: '400px' },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	// Each card glides up and fades in the first time it scrolls into view,
	// so scrolling the feed feels smooth. Cards already on screen show at
	// once; people who turn motion off just see them.
	const reducedMotion =
		typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	function reveal(node: HTMLElement) {
		if (reducedMotion || typeof IntersectionObserver === 'undefined') return;
		node.classList.add('hidden');
		const observer = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					node.classList.remove('hidden');
					node.classList.add('shown');
					observer.disconnect();
				}
			},
			{ rootMargin: '0px 0px -40px 0px', threshold: 0.05 },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}

	const devlogs = $derived(feeds.devlogs.items);
	const projects = $derived(feeds.projects.items);
	const current = $derived(feeds[tab]);
</script>

<h1>Explore</h1>

<div class="tabs" role="tablist" aria-label="What to explore">
	<button
		type="button"
		role="tab"
		aria-selected={tab === 'devlogs'}
		class:active={tab === 'devlogs'}
		onclick={() => (view.tab = 'devlogs')}>devlogs</button
	>
	<button
		type="button"
		role="tab"
		aria-selected={tab === 'projects'}
		class:active={tab === 'projects'}
		onclick={() => (view.tab = 'projects')}>projects</button
	>
</div>

{#if tab === 'devlogs'}
	<ol class="feed">
		{#each devlogs as devlog (devlog.devlogId)}
			<!-- the devlog in its white card, and a slim rail of actions just
			     outside it on the right. The card is drawn by its own layer
			     behind the left column, so the rail stays off it. DevlogSocial
			     places its parts (rail, emoji, comments) in this grid. -->
			<li class="devlog" use:reveal>
				<div class="tk-card box" aria-hidden="true"></div>
				<div class="main">
				<!-- who posted it; the project as the card's heading, then their
				     name and when -->
				<header class="head">
					<Avatar src={devlog.author.avatarUrl} size="34px" />
					<div class="head-text">
						<h2 class="project">
							<!-- a project that hasn't been submitted yet has no public page to open -->
							{#if devlog.project.hasPage}
								<a
									href="/app?window=view-project&project={devlog.project.projectId}"
									onclick={(e) => openProject(e, devlog.project.projectId)}
								>
									{devlog.project.projectTitle}
								</a>
							{:else}
								{devlog.project.projectTitle}
							{/if}
						</h2>
						<p class="byline">
							<span class="by-word">by</span>
							<span class="tk-tag author">{devlog.author.displayName ?? 'a Taiyaki maker'}</span>
							<span class="tk-muted date">{formatDate(devlog.createdAt)}</span>
						</p>
					</div>
				</header>
				<div class="body"><Markdown source={devlog.content} devlog /></div>
				{#if devlog.imageUrls.length > 0}
					<ul class="gallery" class:single={devlog.imageUrls.length === 1}>
						{#each devlog.imageUrls as url, n (n)}
							<li>
								<a href={url} target="_blank" rel="noopener noreferrer">
									<img src={url} alt="Screenshot {n + 1}" loading="lazy" />
								</a>
							</li>
						{/each}
					</ul>
				{/if}
				{#if devlog.videoUrl}
					<!-- svelte-ignore a11y_media_has_caption -->
					<video src={devlog.videoUrl} controls playsinline preload="metadata"></video>
				{/if}
				</div>
				<DevlogSocial
					devlogId={devlog.devlogId}
					bind:reactions={devlog.reactions}
					bind:commentCount={devlog.commentCount}
				/>
			</li>
		{/each}
	</ol>
{:else}
	<div class="tk-grid">
		{#each projects as project (project.projectId)}
			<a
				href="/app?window=view-project&project={project.projectId}"
				onclick={(e) => openProject(e, project.projectId)}
				class="tk-tile"
			>
				{#if project.screenshotUrl}
					<img src={project.screenshotUrl} alt="" class="tk-tile-cover" loading="lazy" />
				{/if}
				<div class="tk-tile-body">
					<h3>{project.projectTitle}</h3>
					{#if project.description}
						<p class="tk-muted">{project.description}</p>
					{/if}
					<p class="tk-row tags">
						{#if project.author.displayName}
							<span class="tk-tag by" title={project.author.displayName}>by {project.author.displayName}</span>
						{/if}
						{#if project.devlogCount > 0}
							<span class="tk-tag tk-tag--grass">
								{project.devlogCount} devlog{project.devlogCount === 1 ? '' : 's'}
							</span>
						{/if}
					</p>
				</div>
			</a>
		{/each}
	</div>
{/if}

{#if current.error}
	<p class="tk-card" role="alert">{current.error}</p>
{/if}

{#if current.done}
	{#if current.items.length === 0}
		<p class="tk-onSky">
			{tab === 'devlogs'
				? "No devlogs yet. Once people post some, they'll show up here."
				: "No projects yet. Once people ship, they'll show up here."}
		</p>
	{:else}
		<p class="tk-muted end">that's everything for now!</p>
	{/if}
{:else}
	{#key tab}
		<div use:autoLoad={tab} class="more">
			<button type="button" class="tk-button--ghost" disabled={current.loading} onclick={() => loadMore(tab)}>
				{current.loading ? 'loading…' : 'load more'}
			</button>
		</div>
	{/key}
{/if}

<style>
	.tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 16px 28px;
		margin-bottom: 28px;
	}

	/* The theme draws every button as a hand-drawn box (::before) and its
	   shadow (a drop-shadow of --box-shadow), so the tabs only set those
	   colours. A plain background here would draw a square box behind the
	   drawn one. */
	.tabs button {
		margin: 0;
		padding: 8px 24px 4px;
		font-size: 24px;
		--box-fill: #fff;
		--box-shadow: 0 0 0 transparent;
		color: var(--ink);
	}

	.tabs button.active {
		--box-fill: var(--sky-deep);
		--box-shadow: -6px 5px 0 var(--sky);
		color: var(--sky-pale);
	}

	/* Compact cards, so the feed reads like a calm scroll: the devlog in a
	   white card on the left (with its emoji and comments inside), and a slim
	   rail of actions (heart, comment, add emoji) just outside on the right.
	   The card's box is a layer spanning the left column, behind everything. */
	.devlog {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 44px;
		grid-template-rows: auto auto auto;
		grid-template-areas:
			'main rail'
			'chips rail'
			'thread rail';
		column-gap: 6px;
	}

	.box {
		grid-column: 1;
		grid-row: 1 / -1;
		margin: 0;
		padding: 0;
	}

	/* everything in the card sits above the box, inset from its edges */
	.devlog > :global(:not(.box)) {
		position: relative;
		z-index: 1;
	}

	.main {
		grid-area: main;
		min-width: 0;
		padding: 14px 18px 14px;
	}

	/* the scroll-in: up a little and faded until it's in view */
	.devlog:global(.hidden) {
		opacity: 0;
		transform: translateY(18px) scale(0.985);
	}

	.devlog:global(.shown) {
		opacity: 1;
		transform: none;
		transition:
			opacity 420ms ease-out,
			transform 520ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.head {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 8px;
	}

	.head-text {
		min-width: 0;
	}

	/* The project, as the card's heading: a little bigger than the text and
	   in the caramel brown, so it doesn't read as the first line of the
	   devlog. Not the theme's h2 (page sized, in the window's pale tan). */
	.devlog .project {
		margin: 0 0 1px;
		font-size: clamp(18px, 1vw + 14px, 22px);
		line-height: 1.15;
		color: #b5762f;
		overflow-wrap: anywhere;
	}

	/* the devlog itself, a size down from the theme's body text */
	.body {
		font-size: 17px;
		line-height: 1.45;
	}

	.body :global(p) {
		margin: 0 0 0.5em;
	}

	.body :global(p:last-child) {
		margin-bottom: 0;
	}

	.devlog .project a {
		color: inherit;
		text-decoration: none;
	}

	.devlog .project a:hover {
		text-decoration: underline;
		text-decoration-thickness: 3px;
		text-underline-offset: 4px;
	}

	.byline {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 6px;
		margin: 0;
		font-size: 14px;
	}

	.by-word {
		color: var(--ink-soft);
	}

	/* the author's name on its own little cream box, upright and in the dark
	   ink, so it stands apart from the project and the devlog text. Display
	   names are capped at 24 characters, but one long word still shouldn't
	   push the date off the card. */
	.author {
		--box-fill: #fdebc9;
		color: #6b4a22;
		font-size: 14px;
		padding: 2px 8px 0;
		font-style: normal;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	/* the tag doesn't wrap, so a long name gets cut off on a narrow tile */
	.by {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* fills the (narrow) explore window, lined up on the left with the
	   heading and the tabs */
	.feed {
		list-style: none;
		width: 100%;
		margin: 0;
		/* keeps the action rail clear of the window's x, which stays pinned to
		   the top right while the feed scrolls under it */
		padding: 0 52px 0 0;
		display: grid;
		gap: 14px;
	}

	/* pictures as a row of small thumbnails (click for the full size) */
	.gallery {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
		gap: 8px;
		margin: 10px 0 0;
		padding: 0;
	}

	.gallery a {
		display: block;
	}

	.gallery img {
		display: block;
		width: 100%;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: 8px 6px 7px 9px / 7px 9px 6px 8px;
	}

	.gallery.single {
		display: block;
	}

	.gallery.single img {
		width: auto;
		max-width: 100%;
		max-height: 200px;
		aspect-ratio: auto;
	}

	video {
		display: block;
		max-width: min(100%, 320px);
		max-height: 180px;
		margin: 10px 0 0;
		background: #000;
		border-radius: 8px;
	}

	.tags {
		margin-top: auto;
		margin-bottom: 0;
		padding-top: 12px;
	}

	.more {
		display: flex;
		justify-content: center;
		margin-top: 24px;
	}

	.end {
		text-align: center;
		margin-top: 24px;
	}
</style>
