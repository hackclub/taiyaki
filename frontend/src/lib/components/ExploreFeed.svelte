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
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { pushState } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import Markdown from './announcements/Markdown.svelte';
	import Avatar from './Avatar.svelte';
	import DevlogComments from './DevlogComments.svelte';
	import DevlogSocial from './DevlogSocial.svelte';

	// What everyone else is making: newest devlogs, or a tab to scroll through
	// projects instead. Every devlog shows, shipped or not; the projects tab
	// only lists shipped projects (an approved submission). Authors show by
	// Slack display name, else first name. A devlog's comments open in a pane
	// beside the feed.
	const tab = $derived(view.tab);

	function setTab(next: Tab) {
		if (next !== 'devlogs') showComments(null);
		view.tab = next;
	}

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
		node.classList.add('unrevealed');
		const observer = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					node.classList.remove('unrevealed');
					node.classList.add('revealed');
					observer.disconnect();
				}
			},
			{ rootMargin: '0px 0px -40px 0px', threshold: 0.05 },
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	// ---- the comments pane ----------------------------------------------------
	// Which devlog's comments are open. Not kept with the feeds: closing the
	// window (or opening a project) closes the pane.
	let commentsFor = $state<number | null>(null);
	const selected = $derived(
		commentsFor === null ? null : (feeds.devlogs.items.find((d) => d.devlogId === commentsFor) ?? null),
	);

	let feedList = $state<HTMLElement>();
	let paneSlot = $state<HTMLElement>();
	// where the feed was scrolled to before the pane covered it (on a phone)
	let feedScroll = 0;

	const cardFor = (id: number) => feedList?.querySelector<HTMLElement>(`[data-devlog="${id}"]`) ?? null;

	function scrollParent(node: HTMLElement) {
		for (let el = node.parentElement; el; el = el.parentElement) {
			if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el;
		}
		return null;
	}

	// Opening or closing the pane changes how wide the feed is, so the cards
	// re-wrap and the one you clicked would jump. This keeps that card at the
	// same spot on screen. On a phone the pane covers the feed instead, so
	// closing it goes back to where the feed was.
	async function showComments(id: number | null) {
		const anchorId = id ?? commentsFor;
		if (anchorId === null || id === commentsFor) return;
		const card = cardFor(anchorId);
		const scroller = card && scrollParent(card);
		const cardShown = !!card?.offsetParent;
		const before = cardShown ? card!.getBoundingClientRect().top : 0;
		if (scroller && cardShown) feedScroll = scroller.scrollTop;
		const focusWasInPane = !!paneSlot?.contains(document.activeElement);

		commentsFor = id;
		await tick();

		if (card && scroller && card.offsetParent) {
			if (cardShown) scroller.scrollTop += card.getBoundingClientRect().top - before;
			else scroller.scrollTop = feedScroll;
		}
		// closing from inside the pane puts you back on the card's button
		if (id === null && focusWasInPane) {
			card?.querySelector<HTMLElement>('[data-comments-button]')?.focus({ preventScroll: true });
		}
	}

	function toggleComments(id: number) {
		showComments(commentsFor === id ? null : id);
	}

	function setCommentCount(id: number, count: number) {
		const devlog = feeds.devlogs.items.find((d) => d.devlogId === id);
		if (devlog) devlog.commentCount = count;
	}

	// Escape closes the pane first, and only then the window. (The emoji
	// picker claims Escape for itself while it's open.)
	function onKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented || commentsFor === null) return;
		e.preventDefault();
		showComments(null);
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

<svelte:window onkeydown={onKeydown} />

<div class="explore" class:split={!!selected}>
	<div class="main">
		<h1>Explore</h1>

		<div class="tabs" role="tablist" aria-label="What to explore">
			<button
				type="button"
				role="tab"
				aria-selected={tab === 'devlogs'}
				class:active={tab === 'devlogs'}
				onclick={() => setTab('devlogs')}>devlogs</button
			>
			<button
				type="button"
				role="tab"
				aria-selected={tab === 'projects'}
				class:active={tab === 'projects'}
				onclick={() => setTab('projects')}>projects</button
			>
		</div>

		{#if tab === 'devlogs'}
			<ol class="feed" bind:this={feedList}>
				{#each devlogs as devlog (devlog.devlogId)}
					<li
						class="tk-card devlog"
						class:active={commentsFor === devlog.devlogId}
						data-devlog={devlog.devlogId}
						use:reveal
					>
						<!-- who posted it on the left; the project as the card's heading,
						     then their name and when -->
						<header class="head">
							<Avatar src={devlog.author.avatarUrl} size="48px" />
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
						<DevlogSocial
							devlogId={devlog.devlogId}
							bind:reactions={devlog.reactions}
							commentCount={devlog.commentCount}
							commentsOpen={commentsFor === devlog.devlogId}
							oncomments={() => toggleComments(devlog.devlogId)}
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
								<div class="tk-muted"><Markdown source={project.description} devlog card /></div>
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
	</div>

	{#if selected}
		<div
			class="pane-slot"
			bind:this={paneSlot}
			in:fly={{ x: 24, duration: reducedMotion ? 0 : 240, easing: cubicOut }}
		>
			{#key selected.devlogId}
				<DevlogComments devlog={selected} oncount={setCommentCount} onclose={() => showComments(null)} />
			{/key}
		</div>
	{/if}
</div>

<style>
	/* The feed fills the window; with comments open it shares it with the
	   pane on the right. Both start at the top of the window's scrolling
	   part, so the pane can sit level with the heading. */
	.explore {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		column-gap: 34px;
		/* the pane sits just under the window's x and stays put while the
		   feed scrolls; these come from Window */
		--pane-top: calc(var(--window-x-top, 24px) + var(--window-x-size, 72px) + 14px);
	}

	.explore.split {
		grid-template-columns: minmax(0, 1fr) clamp(320px, 34%, 420px);
	}

	.main {
		grid-column: 1;
		grid-row: 1;
		min-width: 0;
	}

	/* Pinned with sticky, from just under the x to the bottom of the
	   window. The top margin puts it there before you scroll too, and its
	   height is what's left of the window's scrolling part. (Sticky counts
	   from inside the scrolling part's padding, hence taking it off.) */
	.pane-slot {
		grid-column: 2;
		grid-row: 1;
		align-self: start;
		position: sticky;
		top: calc(var(--pane-top) - var(--window-pad-top, 20px));
		z-index: 2;
		height: calc(var(--window-body-max, 80svh) - var(--pane-top) - var(--window-pad-bottom, 48px));
		margin-top: calc(var(--pane-top) - var(--window-pad-top, 20px));
	}

	/* No room for both on a phone or a small window: the pane takes over,
	   under the heading, and closing it brings the feed back */
	@media (max-width: 960px) {
		.explore.split {
			grid-template-columns: minmax(0, 1fr);
		}

		.explore.split .main > :not(h1) {
			display: none;
		}

		.pane-slot {
			grid-column: 1;
		}
	}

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

	.feed {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 26px;
	}

	/* the theme's white card, full width; the one whose comments are open
	   gets a darker shadow so you can see which it is */
	.devlog {
		padding: 22px 26px 16px;
		transition: filter 200ms ease;
	}

	.devlog.active {
		--box-shadow: -9px 6px 0 #c58a45;
	}

	/* the scroll-in: up a little and faded until it's in view */
	.devlog:global(.unrevealed) {
		opacity: 0;
		transform: translateY(18px) scale(0.985);
	}

	.devlog:global(.revealed) {
		opacity: 1;
		transform: none;
		transition:
			opacity 420ms ease-out,
			transform 520ms cubic-bezier(0.22, 1, 0.36, 1),
			filter 200ms ease;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-bottom: 14px;
	}

	.head-text {
		min-width: 0;
	}

	/* The project, as the card's heading: bigger than the text and in the
	   caramel brown, so it doesn't read as the first line of the devlog.
	   Not the theme's h2 (page sized, in the window's pale tan). */
	.devlog .project {
		margin: 0 0 4px;
		font-size: clamp(22px, 1vw + 16px, 28px);
		line-height: 1.1;
		color: #b5762f;
		overflow-wrap: anywhere;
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
		gap: 4px 8px;
		margin: 0;
		font-size: 16px;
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
		font-size: 16px;
		font-style: normal;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	/* the devlog itself, a touch under the theme's body text */
	.body {
		font-size: 19px;
		line-height: 1.45;
	}

	.body :global(p:last-child) {
		margin-bottom: 0;
	}

	/* the tag doesn't wrap, so a long name gets cut off on a narrow tile */
	.by {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.gallery {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		max-width: 640px;
		margin: 14px 0 0;
		padding: 0;
	}

	.gallery a {
		display: block;
	}

	.gallery img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 10;
		object-fit: cover;
		border-radius: 8px 6px 7px 9px / 7px 9px 6px 8px;
	}

	.gallery.single {
		display: block;
	}

	.gallery.single img {
		width: auto;
		max-width: 100%;
		max-height: 360px;
		aspect-ratio: auto;
	}

	video {
		display: block;
		max-width: min(100%, 640px);
		max-height: 360px;
		margin: 14px 0 0;
		background: #000;
		border-radius: 8px 6px 7px 9px / 7px 9px 6px 8px;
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
