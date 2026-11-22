<script lang="ts">
	// The actions on a devlog in the explore feed, kept minimal: a slim rail on
	// the card's right with a heart on top, comments under it and an add-emoji
	// button, plus tiny chips for the emoji people have actually used and the
	// comment thread underneath. Its parts sit straight in the card's grid
	// (areas rail, chips and thread; see ExploreFeed), so the root is
	// `display: contents`.
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { reactionEmoji, reactionLabel } from '#lib/devlog-reactions.ts';
	import Avatar from './Avatar.svelte';

	type Reaction = components['schemas']['ExploreReaction'];
	type Comment = components['schemas']['ExploreComment'];

	let {
		devlogId,
		reactions = $bindable(),
		commentCount = $bindable(),
	}: { devlogId: number; reactions: Reaction[]; commentCount: number } = $props();

	const COMMENT_MAX = 500;

	const heart = $derived(reactions.find((r) => r.kind === 'heart'));
	// the other kinds: the ones in use show as chips, all of them in the picker
	const emojiKinds = $derived(reactions.filter((r) => r.kind !== 'heart'));
	const usedEmoji = $derived(emojiKinds.filter((r) => r.count > 0));

	// ---- reactions -------------------------------------------------------
	// Flips straight away, then settles on what the server says (or flips back
	// if it fails).
	let busy = $state<string | null>(null);
	let popHeart = $state(0);

	async function toggle(kind: string) {
		const r = reactions.find((x) => x.kind === kind);
		if (!r || busy) return;
		busy = kind;
		const on = !r.mine;
		const before = reactions.map((x) => ({ ...x }));
		r.mine = on;
		r.count += on ? 1 : -1;
		if (kind === 'heart' && on) popHeart++;
		const params = { params: { path: { devlogId, kind: r.kind } } };
		const { data } = on
			? await api.PUT('/api/explore/devlogs/{devlogId}/reactions/{kind}', params)
			: await api.DELETE('/api/explore/devlogs/{devlogId}/reactions/{kind}', params);
		reactions = data?.reactions ?? before;
		busy = null;
	}

	// the emoji picker: a small row that opens beside the rail
	let picking = $state(false);

	function pick(kind: string) {
		picking = false;
		toggle(kind);
	}

	// closes the picker on a click anywhere else, or Escape
	function dismiss(node: HTMLElement) {
		const onDown = (e: PointerEvent) => {
			if (!node.contains(e.target as Node)) picking = false;
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') picking = false;
		};
		document.addEventListener('pointerdown', onDown, true);
		document.addEventListener('keydown', onKey);
		return {
			destroy() {
				document.removeEventListener('pointerdown', onDown, true);
				document.removeEventListener('keydown', onKey);
			},
		};
	}

	// ---- comments --------------------------------------------------------
	let open = $state(false);
	let comments = $state<Comment[] | null>(null);
	let loadFailed = $state(false);
	let draft = $state('');
	let posting = $state(false);
	let postError = $state('');

	async function toggleComments() {
		open = !open;
		if (open && comments === null) {
			loadFailed = false;
			const { data } = await api.GET('/api/explore/devlogs/{devlogId}/comments', {
				params: { path: { devlogId } },
			});
			if (data) comments = data;
			else loadFailed = true;
		}
	}

	async function post(e: SubmitEvent) {
		e.preventDefault();
		const body = draft.trim();
		if (!body || posting) return;
		posting = true;
		postError = '';
		const { data, error, response } = await api.POST('/api/explore/devlogs/{devlogId}/comments', {
			params: { path: { devlogId } },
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
		comments = [...(comments ?? []), data];
		commentCount += 1;
		draft = '';
	}

	async function remove(c: Comment) {
		const { error } = await api.DELETE('/api/explore/comments/{commentId}', {
			params: { path: { commentId: c.commentId } },
		});
		if (error) return;
		comments = (comments ?? []).filter((x) => x.commentId !== c.commentId);
		commentCount = Math.max(0, commentCount - 1);
	}

	const ago = (iso: string) => {
		const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
		if (mins < 1) return 'now';
		if (mins < 60) return `${mins}m`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `${hours}h`;
		return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	};
</script>

<div class="social">
	<!-- the rail: heart, comments, add emoji -->
	<div class="rail">
		{#if heart}
			<button
				type="button"
				class="tk-plain act heart"
				class:on={heart.mine}
				aria-pressed={heart.mine}
				aria-label={heart.mine ? `unheart (${heart.count})` : `heart (${heart.count})`}
				disabled={busy === 'heart'}
				onclick={() => toggle('heart')}
			>
				{#key popHeart}
					<svg viewBox="0 0 24 24" class="icon" class:pop={popHeart > 0} aria-hidden="true">
						<path
							d="M12 20.5s-7.5-4.6-9.2-9.3C1.6 7.8 3.8 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.9 1.3-1.8 2.8-2.9 4.8-2.9 3.4 0 5.6 3.3 4.4 6.7-1.7 4.7-9.2 9.3-9.2 9.3z"
						/>
					</svg>
				{/key}
				<span class="n">{heart.count || ''}</span>
			</button>
		{/if}

		<button
			type="button"
			class="tk-plain act"
			class:on={open}
			aria-expanded={open}
			aria-label="comments ({commentCount})"
			onclick={toggleComments}
		>
			<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
				<path d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5h-1A1.5 1.5 0 0 1 3 16V7a1.5 1.5 0 0 1 1.5-1.5z" />
			</svg>
			<span class="n">{commentCount || ''}</span>
		</button>

		<div class="picker-anchor" use:dismiss>
			<button
				type="button"
				class="tk-plain act"
				class:on={picking}
				aria-expanded={picking}
				aria-label="add an emoji"
				onclick={() => (picking = !picking)}
			>
				<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
					<circle cx="11" cy="12.5" r="7.5" />
					<path d="M8.2 14.4c.8 1 1.8 1.5 2.8 1.5s2-.5 2.8-1.5" />
					<circle cx="8.6" cy="10.6" r=".6" class="dot" />
					<circle cx="13.4" cy="10.6" r=".6" class="dot" />
					<path d="M19.5 2.5v5M17 5h5" />
				</svg>
			</button>
			{#if picking}
				<div class="picker" role="menu" aria-label="emoji">
					{#each emojiKinds as r (r.kind)}
						<button
							type="button"
							role="menuitemcheckbox"
							aria-checked={r.mine}
							class="tk-plain choice"
							class:on={r.mine}
							aria-label={reactionLabel(r.kind)}
							onclick={() => pick(r.kind)}
						>
							<span class="emoji">{reactionEmoji(r.kind)}</span>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	</div>

	<!-- the emoji people have used, small, under the devlog -->
	{#if usedEmoji.length > 0}
		<div class="chips">
			{#each usedEmoji as r (r.kind)}
				<button
					type="button"
					class="tk-plain chip"
					class:on={r.mine}
					aria-pressed={r.mine}
					aria-label="{reactionLabel(r.kind)}, {r.count}"
					disabled={busy === r.kind}
					onclick={() => toggle(r.kind)}
				>
					<span class="emoji">{reactionEmoji(r.kind)}</span>
					<span class="n">{r.count}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if open}
		<div class="thread">
			{#if loadFailed}
				<p class="note">couldn't load the comments.</p>
			{:else if comments === null}
				<p class="note">loading…</p>
			{:else}
				{#if comments.length === 0}
					<p class="note">no comments yet, say something nice!</p>
				{/if}
				<ul class="comments">
					{#each comments as c (c.commentId)}
						<li>
							<Avatar src={c.author.avatarUrl} size="22px" />
							<p class="line">
								<span class="name">{c.author.displayName ?? 'a Taiyaki maker'}</span>
								<span class="body">{c.body}</span>
								<span class="meta">
									{ago(c.createdAt as unknown as string)}
									{#if c.canDelete}
										· <button type="button" class="tk-plain delete" onclick={() => remove(c)}>delete</button>
									{/if}
								</span>
							</p>
						</li>
					{/each}
				</ul>
			{/if}

			<form class="compose" onsubmit={post}>
				<label class="sr-only" for="comment-{devlogId}">Write a comment</label>
				<input
					id="comment-{devlogId}"
					type="text"
					placeholder="add a comment…"
					maxlength={COMMENT_MAX}
					autocomplete="off"
					bind:value={draft}
					oninput={() => (postError = '')}
				/>
				<button type="submit" class="tk-plain send" disabled={posting || !draft.trim()}>
					{posting ? '…' : 'post'}
				</button>
			</form>
			{#if postError}<p class="note error" role="alert">{postError}</p>{/if}
		</div>
	{/if}
</div>

<style>
	.social {
		display: contents;
	}

	/* above the card's box, which is drawn behind the left column */
	.rail,
	.chips,
	.thread {
		position: relative;
		z-index: 1;
	}

	/* ---- the rail ---- */
	/* just outside the card, on the window's cream, from the card's top */
	.rail {
		grid-area: rail;
		align-self: start;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding-top: 6px;
	}

	.act {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0;
		width: 40px;
		margin: 0;
		padding: 4px 0 2px;
		border: 0;
		border-radius: 12px;
		background: none;
		/* a little darker than inside the card, to read on the cream */
		color: #b88d5c;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			color 160ms ease,
			background 160ms ease;
	}

	.act:hover,
	.act:focus-visible {
		color: #a3784a;
		background: rgb(255 255 255 / 0.45);
	}

	.act.on {
		color: #a3784a;
	}

	.icon {
		width: 24px;
		height: 24px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform 160ms ease;
	}

	.act:hover .icon {
		transform: scale(1.08);
	}

	.icon .dot {
		fill: currentColor;
		stroke: none;
	}

	/* a filled heart once you've hearted it, with a little pop */
	.heart.on {
		color: #e0607e;
	}

	.heart.on .icon {
		fill: currentColor;
	}

	.icon.pop {
		animation: pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	@keyframes pop {
		0% {
			transform: scale(0.6);
		}
		55% {
			transform: scale(1.25);
		}
		100% {
			transform: scale(1);
		}
	}

	.n {
		min-height: 14px;
		font-size: 13px;
		line-height: 14px;
		font-variant-numeric: tabular-nums;
	}

	/* ---- the emoji picker ---- */
	.picker-anchor {
		position: relative;
	}

	.picker {
		position: absolute;
		top: 50%;
		right: calc(100% + 6px);
		z-index: 3;
		display: flex;
		gap: 2px;
		padding: 4px;
		border: 2px solid #f0dfbd;
		border-radius: 999px;
		background: #fffdf8;
		box-shadow: 0 6px 18px rgb(120 80 30 / 0.12);
		transform-origin: right center;
		animation: picker-in 200ms cubic-bezier(0.22, 1, 0.36, 1);
		translate: 0 -50%;
	}

	@keyframes picker-in {
		from {
			opacity: 0;
			transform: scale(0.85);
		}
	}

	.choice {
		width: 34px;
		height: 34px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			transform 140ms ease,
			background 140ms ease;
	}

	.choice:hover {
		transform: scale(1.18);
		background: #fff3dd;
	}

	.choice.on {
		background: #fdebc9;
	}

	/* the system's colour emoji, not the site's hand-drawn font */
	.emoji {
		font-size: 18px;
		line-height: 1;
		font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
	}

	/* ---- used emoji ---- */
	/* inside the card, under the devlog */
	.chips {
		grid-area: chips;
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: -6px;
		padding: 0 18px 12px;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin: 0;
		padding: 2px 7px;
		border: 1.5px solid #f0dfbd;
		border-radius: 999px;
		background: #fffaf1;
		color: #a3845a;
		font-size: 12px;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		animation: chip-in 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.chip .emoji {
		font-size: 13px;
	}

	.chip.on {
		border-color: #e1b779;
		background: #fdebc9;
		color: #6b4a22;
	}

	@keyframes chip-in {
		from {
			opacity: 0;
			transform: scale(0.7);
		}
	}

	/* ---- comments ---- */
	/* inside the card, under the devlog (and its emoji) */
	.thread {
		grid-area: thread;
		padding: 2px 18px 14px;
		animation: thread-in 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	@keyframes thread-in {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}

	.comments {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}

	.comments li {
		display: flex;
		gap: 8px;
		align-items: flex-start;
	}

	.line {
		margin: 0;
		min-width: 0;
		font-size: 14px;
		line-height: 1.4;
		color: #7a5a30;
		overflow-wrap: anywhere;
	}

	.name {
		margin-right: 6px;
		color: #6b4a22;
		font-weight: 700;
	}

	.body {
		white-space: pre-wrap;
	}

	.meta {
		display: block;
		color: #c0a57f;
		font-size: 12px;
	}

	.delete {
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font-size: 12px;
		text-decoration: underline;
		cursor: var(--cursor-hand, pointer);
	}

	.delete:hover {
		color: #a2453a;
	}

	.note {
		margin: 0 0 8px;
		font-size: 13px;
		color: #c0a57f;
	}

	.note.error {
		margin: 6px 0 0;
		color: #a2453a;
	}

	/* the theme stacks form fields in a centred column; this is one line */
	.compose {
		display: flex;
		flex-direction: row !important;
		align-items: center !important;
		gap: 6px;
		margin: 10px 0 0;
	}

	.compose > * {
		align-self: center !important;
	}

	/* The theme's inputs are big, full-width boxes (with rules specific
	   enough to beat a scoped style); this one is a quiet single line next
	   to its button, so it overrides them outright. */
	.compose input[type='text'] {
		flex: 1 !important;
		width: auto !important;
		min-width: 0;
		margin: 0 !important;
		padding: 6px 12px 4px !important;
		border: 1.5px solid #f0dfbd !important;
		border-radius: 999px !important;
		background: #fffaf1 !important;
		box-shadow: none !important;
		font-size: 14px !important;
		line-height: 1.2;
		color: #6b4a22;
	}

	.compose input[type='text']:focus {
		outline: none;
		border-color: #e1b779 !important;
	}

	.send {
		margin: 0;
		padding: 4px 12px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: #b5762f;
		font-size: 14px;
		font-weight: 700;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
	}

	.send:disabled {
		opacity: 0.35;
		cursor: default;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@media (prefers-reduced-motion: reduce) {
		.icon,
		.icon.pop,
		.picker,
		.chip,
		.thread,
		.choice,
		.act {
			animation: none;
			transition: none;
		}
	}
</style>
