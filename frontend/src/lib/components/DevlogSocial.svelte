<script lang="ts">
	// Reactions and comments under a devlog in the explore feed. Quiet on
	// purpose: small pills, no animation beyond a soft fade, and the comments
	// stay tucked away until you open them.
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

	// ---- reactions -------------------------------------------------------
	// Flips straight away, then settles on what the server says (or flips back
	// if it fails).
	let busy = $state<string | null>(null);

	async function toggle(r: Reaction) {
		if (busy) return;
		busy = r.kind;
		const on = !r.mine;
		const before = reactions.map((x) => ({ ...x }));
		r.mine = on;
		r.count += on ? 1 : -1;
		const params = { params: { path: { devlogId, kind: r.kind } } };
		const { data } = on
			? await api.PUT('/api/explore/devlogs/{devlogId}/reactions/{kind}', params)
			: await api.DELETE('/api/explore/devlogs/{devlogId}/reactions/{kind}', params);
		reactions = data?.reactions ?? before;
		busy = null;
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
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m`;
		const hours = Math.round(mins / 60);
		if (hours < 24) return `${hours}h`;
		return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	};
</script>

<div class="social">
	<div class="bar">
		{#each reactions as r (r.kind)}
			<button
				type="button"
				class="tk-plain pill"
				class:mine={r.mine}
				class:zero={r.count === 0}
				aria-pressed={r.mine}
				aria-label="{reactionLabel(r.kind)}, {r.count}"
				title={r.mine ? `take back your ${reactionLabel(r.kind)}` : reactionLabel(r.kind)}
				disabled={busy === r.kind}
				onclick={() => toggle(r)}
			>
				<span class="emoji" aria-hidden="true">{reactionEmoji(r.kind)}</span>
				{#if r.count > 0}<span class="count">{r.count}</span>{/if}
			</button>
		{/each}

		<button
			type="button"
			class="tk-plain pill comments-toggle"
			class:active={open}
			aria-expanded={open}
			onclick={toggleComments}
		>
			<span aria-hidden="true">💬</span>
			{commentCount > 0 ? `${commentCount} comment${commentCount === 1 ? '' : 's'}` : 'comment'}
		</button>
	</div>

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
							<Avatar src={c.author.avatarUrl} size="26px" />
							<div class="comment-text">
								<p class="who">
									<span class="name">{c.author.displayName ?? 'a Taiyaki maker'}</span>
									<span class="when">{ago(c.createdAt as unknown as string)}</span>
									{#if c.canDelete}
										<button type="button" class="tk-plain delete" onclick={() => remove(c)}>delete</button>
									{/if}
								</p>
								<p class="body">{c.body}</p>
							</div>
						</li>
					{/each}
				</ul>
			{/if}

			<form class="compose" onsubmit={post}>
				<label class="sr-only" for="comment-{devlogId}">Write a comment</label>
				<input
					id="comment-{devlogId}"
					type="text"
					placeholder="write a comment…"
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
		margin-top: 10px;
	}

	/* reactions and the comment button in one quiet row */
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}

	.pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 30px;
		margin: 0;
		padding: 2px 10px;
		border: 2px solid #efdcb8;
		border-radius: 999px;
		background: #fffaf1;
		color: #8a6738;
		font-size: 15px;
		line-height: 1;
		/* the theme underlines plain buttons */
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			background 120ms ease,
			border-color 120ms ease,
			opacity 120ms ease;
	}

	.pill:hover {
		border-color: #e1b779;
	}

	/* nobody's added this one yet: just the faint emoji */
	.pill.zero:not(.mine) {
		opacity: 0.55;
	}

	.pill.zero:not(.mine):hover {
		opacity: 1;
	}

	.pill.mine {
		background: #fdebc9;
		border-color: #e1b779;
		color: #6b4a22;
	}

	.pill:disabled {
		cursor: progress;
	}

	/* the system's colour emoji, not the site's hand-drawn font */
	.emoji,
	.comments-toggle > span {
		font-size: 16px;
		font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
	}

	.count {
		font-variant-numeric: tabular-nums;
	}

	/* a small gap after the reactions (not pushed to the far right, where the
	   window's x would sit over it while scrolling) */
	.comments-toggle {
		margin-left: 8px;
	}

	.comments-toggle.active {
		background: #fdebc9;
		border-color: #e1b779;
	}

	.thread {
		margin-top: 10px;
		padding-top: 10px;
		border-top: 2px dashed #f1e2c4;
		animation: fade 160ms ease;
	}

	@keyframes fade {
		from {
			opacity: 0;
		}
	}

	.comments {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}

	.comments li {
		display: flex;
		gap: 8px;
		align-items: flex-start;
	}

	.comment-text {
		min-width: 0;
		flex: 1;
	}

	.who {
		display: flex;
		align-items: baseline;
		gap: 8px;
		margin: 0;
		font-size: 14px;
	}

	.name {
		color: #6b4a22;
		font-weight: 700;
		overflow-wrap: anywhere;
	}

	.when {
		color: #b39a74;
		font-size: 13px;
	}

	/* beside the time (not at the far right, under the window's x) */
	.delete {
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: #b39a74;
		font-size: 13px;
		text-decoration: underline;
		cursor: var(--cursor-hand, pointer);
	}

	.delete:hover {
		color: #a2453a;
	}

	.body {
		margin: 2px 0 0;
		font-size: 15px;
		color: #7a5a30;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}

	.note {
		margin: 0 0 8px;
		font-size: 14px;
		color: #b39a74;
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
		gap: 8px;
		max-width: 560px;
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
		padding: 7px 12px 5px !important;
		border: 2px solid #efdcb8 !important;
		border-radius: 999px !important;
		background: #fffaf1 !important;
		box-shadow: none !important;
		font-size: 15px !important;
		line-height: 1.2;
		color: #6b4a22;
	}

	.compose input[type='text']:focus {
		outline: none;
		border-color: #e1b779;
	}

	.send {
		margin: 0;
		padding: 4px 16px;
		border: 0;
		border-radius: 999px;
		background: #e1b779;
		color: #fff;
		font-size: 15px;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
	}

	.send:disabled {
		opacity: 0.5;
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
		.thread {
			animation: none;
		}

		.pill {
			transition: none;
		}
	}
</style>
