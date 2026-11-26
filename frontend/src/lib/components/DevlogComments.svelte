<script lang="ts" module>
	import type { components } from '#lib/api/index.ts';

	type Comment = components['schemas']['ExploreComment'];

	// Each devlog's comments as last loaded, so switching between devlogs (or
	// closing and reopening one) shows them straight away while a fresh copy
	// loads.
	const cache = new Map<number, Comment[]>();
</script>

<script lang="ts">
	// The comments pane in the explore window: one devlog's comments, oldest
	// first like a chat, with a box at the bottom to add one. ExploreFeed
	// keeps it pinned beside the feed (or over it on a phone), and makes a
	// fresh one for each devlog, so nothing carries over between them.
	import { onMount, tick } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import Avatar from './Avatar.svelte';

	type Devlog = components['schemas']['ExploreDevlog'];

	let {
		devlog,
		oncount,
		onclose,
	}: {
		devlog: Devlog;
		/** the devlog's real comment count, so its card can show it */
		oncount: (devlogId: number, count: number) => void;
		onclose: () => void;
	} = $props();

	// matches the backend's limit (explore/devlog-social.ts)
	const COMMENT_MAX = 500;

	let comments = $state<Comment[] | null>(null);
	let loadFailed = $state(false);
	let draft = $state('');
	let posting = $state(false);
	let postError = $state('');
	// delete takes two clicks: the first asks "delete it?"
	let confirming = $state<number | null>(null);
	let deleting = $state<number | null>(null);
	let deleteFailed = $state<number | null>(null);

	let list = $state<HTMLElement>();
	let field = $state<HTMLTextAreaElement>();

	const devlogId = $derived(devlog.devlogId);
	const count = $derived(comments?.length ?? devlog.commentCount);

	async function load() {
		const id = devlogId;
		comments = cache.get(id) ?? null;
		loadFailed = false;
		if (comments) scrollToEnd('auto');
		const { data } = await api.GET('/api/explore/devlogs/{devlogId}/comments', {
			params: { path: { devlogId: id } },
		});
		if (!data) {
			loadFailed = comments === null;
			return;
		}
		comments = data;
		cache.set(id, data);
		oncount(id, data.length);
		scrollToEnd('auto');
	}

	// put the cursor in the box straight away (not on touch screens, where
	// that would throw the keyboard up over the comments)
	onMount(() => {
		load();
		if (matchMedia('(pointer: fine)').matches) field?.focus({ preventScroll: true });
		return () => clearTimeout(confirmTimer);
	});

	async function scrollToEnd(behavior: ScrollBehavior = 'smooth') {
		await tick();
		list?.scrollTo({ top: list.scrollHeight, behavior });
	}

	// The box grows with what you type, up to a few lines (its max-height),
	// and only scrolls (with a scrollbar) past that.
	function resize() {
		if (!field) return;
		field.style.height = 'auto';
		const wanted = field.scrollHeight + field.offsetHeight - field.clientHeight;
		field.style.height = `${wanted}px`;
		field.style.overflowY = wanted > parseFloat(getComputedStyle(field).maxHeight) ? 'auto' : 'hidden';
	}

	// Enter posts; Shift+Enter is a new line
	function onKeydown(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
		e.preventDefault();
		(e.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
	}

	async function post(e: SubmitEvent) {
		e.preventDefault();
		const body = draft.trim();
		if (!body || posting) return;
		const id = devlogId;
		posting = true;
		postError = '';
		const { data, error, response } = await api.POST('/api/explore/devlogs/{devlogId}/comments', {
			params: { path: { devlogId: id } },
			body: { body },
		});
		posting = false;
		if (!data) {
			postError =
				response?.status === 429
					? "that's a lot of comments! wait a minute and try again"
					: ((error as { error?: string })?.error ?? "couldn't post that, try again?");
			return;
		}
		const next = [...(cache.get(id) ?? []), data];
		cache.set(id, next);
		oncount(id, next.length);
		comments = next;
		draft = '';
		await tick();
		resize();
		scrollToEnd();
	}

	let confirmTimer: ReturnType<typeof setTimeout> | undefined;

	async function remove(c: Comment) {
		if (deleting !== null) return;
		clearTimeout(confirmTimer);
		if (confirming !== c.commentId) {
			confirming = c.commentId;
			deleteFailed = null;
			confirmTimer = setTimeout(() => (confirming = null), 4000);
			return;
		}
		confirming = null;
		deleting = c.commentId;
		const id = devlogId;
		const { error } = await api.DELETE('/api/explore/comments/{commentId}', {
			params: { path: { commentId: c.commentId } },
		});
		deleting = null;
		if (error) {
			deleteFailed = c.commentId;
			return;
		}
		const next = (cache.get(id) ?? []).filter((x) => x.commentId !== c.commentId);
		cache.set(id, next);
		oncount(id, next.length);
		comments = next;
	}

	const nameOf = (c: Comment) => c.author.displayName ?? 'a Taiyaki maker';

	function ago(iso: string) {
		const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `${hours}h ago`;
		const days = Math.round(hours / 24);
		if (days < 7) return `${days}d ago`;
		return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	}

	const fullDate = (iso: string) =>
		new Date(iso).toLocaleString('en-US', {
			month: 'short',
			day: 'numeric',
			year: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
</script>

<section class="tk-card pane" id="devlog-comments" aria-labelledby="devlog-comments-title">
	<header class="head">
		<div class="head-text">
			<h2 id="devlog-comments-title">
				comments{#if count > 0}<span class="count">{count}</span>{/if}
			</h2>
			<p class="about">on <span class="project">{devlog.project.projectTitle}</span></p>
		</div>
		<button type="button" class="tk-plain dismiss" aria-label="Close comments" onclick={onclose}>x</button>
	</header>

	<div class="list" bind:this={list}>
		{#if loadFailed}
			<div class="empty">
				<p>couldn't load the comments.</p>
				<button type="button" class="tk-plain retry" onclick={load}>try again</button>
			</div>
		{:else if comments === null}
			<ul class="skeleton" aria-label="loading comments">
				{#each [72, 48, 60] as width, n (n)}
					<li>
						<span class="ghost pic"></span>
						<span class="ghost-lines">
							<span class="ghost line short"></span>
							<span class="ghost line" style:width="{width}%"></span>
						</span>
					</li>
				{/each}
			</ul>
		{:else if comments.length === 0}
			<div class="empty">
				<svg viewBox="0 0 24 24" class="empty-icon" aria-hidden="true">
					<path
						d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5h-1A1.5 1.5 0 0 1 3 16V7a1.5 1.5 0 0 1 1.5-1.5z"
					/>
				</svg>
				<p class="empty-title">no comments yet</p>
				<p>be the first to say something nice!</p>
			</div>
		{:else}
			<ol class="comments">
				{#each comments as c (c.commentId)}
					<li class="comment" class:fading={deleting === c.commentId}>
						<!-- their first letter, under the picture, for people with no
						     picture (or one that doesn't load) -->
						<span class="pic" aria-hidden="true">
							<span class="initial">{nameOf(c).charAt(0)}</span>
							<Avatar src={c.author.avatarUrl} size="36px" />
						</span>
						<div class="comment-main">
							<p class="meta">
								<span class="name">{nameOf(c)}</span>
								<time datetime={c.createdAt} title={fullDate(c.createdAt)}>{ago(c.createdAt)}</time>
								{#if c.canDelete}
									<button
										type="button"
										class="tk-plain delete"
										class:confirm={confirming === c.commentId}
										disabled={deleting === c.commentId}
										onclick={() => remove(c)}
									>
										{confirming === c.commentId ? 'delete it?' : 'delete'}
									</button>
								{/if}
							</p>
							<p class="text">{c.body}</p>
							{#if deleteFailed === c.commentId}
								<p class="failed" role="alert">couldn't delete that, try again?</p>
							{/if}
						</div>
					</li>
				{/each}
			</ol>
		{/if}
	</div>

	<form class="composer" onsubmit={post}>
		<label class="sr-only" for="devlog-comment-field">Write a comment</label>
		<div class="row">
			<textarea
				id="devlog-comment-field"
				bind:this={field}
				bind:value={draft}
				rows="1"
				maxlength={COMMENT_MAX}
				placeholder="add a comment…"
				oninput={() => {
					postError = '';
					resize();
				}}
				onkeydown={onKeydown}
			></textarea>
			<button type="submit" class="send" disabled={posting || !draft.trim()}>
				{posting ? 'posting' : 'post'}
			</button>
		</div>
		{#if postError}
			<p class="hint error" role="alert">{postError}</p>
		{:else if draft.length > COMMENT_MAX - 100}
			<p class="hint">{COMMENT_MAX - draft.length} characters left</p>
		{:else if draft}
			<p class="hint">enter to post, shift + enter for a new line</p>
		{/if}
	</form>
</section>

<style>
	/* a white drawn card like the devlogs, filling its slot: the header, the
	   comments (which scroll), and the box to write in at the bottom */
	.pane {
		display: flex;
		flex-direction: column;
		height: 100%;
		margin: 0;
		padding: 0;
	}

	/* ---- header ---- */
	.head {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding: 18px 14px 12px 22px;
		border-bottom: 2px dashed #f3e3c4;
	}

	.head-text {
		flex: 1;
		min-width: 0;
	}

	.head h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		font-size: 26px;
		line-height: 1.1;
		color: #b5762f;
	}

	.count {
		padding: 3px 9px 1px;
		border-radius: 999px;
		background: #fdebc9;
		color: #8a5a22;
		font-size: 15px;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}

	.about {
		margin: 4px 0 0;
		overflow: hidden;
		font-size: 15px;
		color: var(--ink-soft);
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.about .project {
		color: var(--ink);
	}

	/* (two classes, to outrank the theme's .tk .tk-plain) */
	.head .dismiss {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		margin: -4px 0 0;
		padding: 0 0 3px;
		border-radius: 50%;
		color: var(--ink-soft);
		font: 26px/1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			background 140ms ease,
			color 140ms ease;
	}

	.dismiss:hover,
	.dismiss:focus-visible {
		background: #fdf1dc;
		color: var(--ink);
	}

	/* ---- the comments ---- */
	.list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: #f0dcb6 transparent;
		padding: 16px 18px 16px 22px;
	}

	.comments {
		list-style: none;
		display: grid;
		gap: 18px;
		margin: 0;
		padding: 0;
	}

	.comment {
		display: grid;
		grid-template-columns: 36px minmax(0, 1fr);
		gap: 12px;
		animation: comment-in 260ms cubic-bezier(0.22, 1, 0.36, 1);
		transition: opacity 160ms ease;
	}

	.comment.fading {
		opacity: 0.4;
	}

	@keyframes comment-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}

	.pic {
		position: relative;
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: 30% 26% 28% 32% / 28% 32% 26% 30%;
		background: #fdebc9;
		color: #b5762f;
		font-size: 18px;
		line-height: 1;
		text-transform: lowercase;
	}

	.pic :global(.avatar) {
		position: absolute;
		inset: 0;
	}

	.comment-main {
		min-width: 0;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 8px;
		margin: 0;
		font-size: 16px;
		line-height: 1.3;
	}

	.name {
		color: #6b4a22;
		overflow-wrap: anywhere;
	}

	time {
		color: #c0a57f;
		font-size: 14px;
	}

	.text {
		margin: 2px 0 0;
		font-size: 17px;
		line-height: 1.4;
		color: var(--ink);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	/* delete sits at the end of the name line and shows on the comment
	   you're pointing at (always on touch screens) */
	.meta .delete {
		margin: 0 0 0 auto;
		padding: 0;
		color: #c0a57f;
		font: 14px/1.3 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		opacity: 0;
		transition:
			opacity 140ms ease,
			color 140ms ease;
	}

	.comment:hover .delete,
	.delete:focus-visible,
	.delete.confirm {
		opacity: 1;
	}

	@media (hover: none) {
		.delete {
			opacity: 1;
		}
	}

	.delete:hover,
	.delete.confirm {
		color: var(--danger);
	}

	.failed {
		margin: 2px 0 0;
		color: var(--danger);
		font-size: 14px;
		font-style: normal;
	}

	/* ---- loading, empty and failed ---- */
	.skeleton {
		list-style: none;
		display: grid;
		gap: 20px;
		margin: 0;
		padding: 0;
	}

	.skeleton li {
		display: grid;
		grid-template-columns: 36px minmax(0, 1fr);
		gap: 12px;
	}

	.ghost {
		display: block;
		background: #f8ecd6;
		animation: pulse 1.2s ease-in-out infinite alternate;
	}

	.ghost.pic {
		border-radius: 30% 26% 28% 32% / 28% 32% 26% 30%;
	}

	.ghost-lines {
		display: grid;
		gap: 8px;
		padding-top: 4px;
	}

	.ghost.line {
		height: 12px;
		border-radius: 6px;
	}

	.ghost.line.short {
		width: 30%;
	}

	@keyframes pulse {
		to {
			opacity: 0.45;
		}
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 100%;
		padding: 12px;
		text-align: center;
		color: var(--ink-soft);
		font-size: 16px;
	}

	.empty p {
		margin: 0;
	}

	.empty-icon {
		width: 44px;
		height: 44px;
		margin-bottom: 10px;
		fill: #fdf1dc;
		stroke: #e9cf9f;
		stroke-width: 1.5;
		stroke-linejoin: round;
	}

	.empty-title {
		color: var(--ink);
		font-size: 19px;
	}

	.empty .retry {
		margin-top: 6px;
		color: #b5762f;
		font: inherit;
	}

	/* ---- the box to write in ---- */
	/* the theme stacks a form's fields in a column; this is one row */
	.composer {
		display: block;
		max-width: none;
		padding: 12px 16px 14px 22px;
		border-top: 2px dashed #f3e3c4;
	}

	.row {
		display: flex;
		align-items: flex-end;
		gap: 10px;
	}

	.composer textarea {
		flex: 1;
		min-width: 0;
		max-height: 168px;
		margin: 0;
		padding: 9px 14px 7px;
		border: 2px solid #f3e3c4;
		background: #fffaf1;
		font-size: 17px;
		font-style: normal;
		line-height: 1.4;
		resize: none;
		overflow-y: hidden;
		transition:
			border-color 140ms ease,
			background 140ms ease;
	}

	.composer textarea:focus {
		border-color: #e1b779;
		background: #fff;
	}

	/* the theme's drawn button, a size down to sit beside the box */
	.send {
		flex: none;
		margin: 0 0 2px;
		padding: 7px 18px 4px;
		font-size: 19px;
	}

	.hint {
		margin: 6px 0 0;
		font-size: 13px;
		color: #c0a57f;
	}

	.hint.error {
		color: var(--danger);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	/* a little tighter on a phone, so the box keeps room beside the button */
	@media (max-width: 600px) {
		.head {
			padding: 14px 10px 10px 16px;
		}

		.list {
			padding: 14px 14px 14px 16px;
		}

		.composer {
			padding: 10px 12px 12px 16px;
		}

		.send {
			padding: 7px 14px 4px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.comment,
		.ghost {
			animation: none;
		}
	}
</style>
