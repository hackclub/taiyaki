<script lang="ts">
	// The row of actions at the bottom of a devlog card in the explore feed: a
	// heart, the comments button (the comments themselves open in a pane beside
	// the feed, see DevlogComments), the emoji people have used as chips, and a
	// button that opens a small picker of the rest.
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { reactionEmoji, reactionLabel } from '#lib/devlog-reactions.ts';

	type Reaction = components['schemas']['ExploreReaction'];

	let {
		devlogId,
		reactions = $bindable(),
		commentCount,
		commentsOpen,
		oncomments,
	}: {
		devlogId: number;
		reactions: Reaction[];
		commentCount: number;
		/** whether this devlog's comments are the ones open in the pane */
		commentsOpen: boolean;
		oncomments: () => void;
	} = $props();

	const heart = $derived(reactions.find((r) => r.kind === 'heart'));
	// the other kinds: the ones in use show as chips, all of them in the picker
	const emojiKinds = $derived(reactions.filter((r) => r.kind !== 'heart'));
	const usedEmoji = $derived(emojiKinds.filter((r) => r.count > 0));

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

	let picking = $state(false);

	function pick(kind: string) {
		picking = false;
		toggle(kind);
	}

	// Closes the picker on a click anywhere else, or Escape. Escape is claimed
	// so it only closes the picker, not the comments pane or the window.
	function dismiss(node: HTMLElement) {
		const onDown = (e: PointerEvent) => {
			if (!node.contains(e.target as Node)) picking = false;
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== 'Escape' || !picking) return;
			e.preventDefault();
			picking = false;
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
</script>

<div class="social">
	{#if heart}
		<button
			type="button"
			class="tk-plain act heart"
			class:on={heart.mine}
			aria-pressed={heart.mine}
			aria-label="heart, {heart.count}"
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
			{#if heart.count > 0}<span class="n">{heart.count}</span>{/if}
		</button>
	{/if}

	<button
		type="button"
		class="tk-plain act comments"
		class:on={commentsOpen}
		aria-expanded={commentsOpen}
		aria-controls="devlog-comments"
		aria-label="comments, {commentCount}"
		data-comments-button
		onclick={oncomments}
	>
		<svg viewBox="0 0 24 24" class="icon" aria-hidden="true">
			<path
				d="M4.5 5.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17.5h-1A1.5 1.5 0 0 1 3 16V7a1.5 1.5 0 0 1 1.5-1.5z"
			/>
		</svg>
		{#if commentCount > 0}<span class="n">{commentCount}</span>{/if}
	</button>

	{#if usedEmoji.length > 0}
		<span class="sep" aria-hidden="true"></span>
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
	{/if}

	<div class="picker-anchor" use:dismiss>
		<button
			type="button"
			class="tk-plain act add"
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

<style>
	.social {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin-top: 18px;
		/* pulled left by the buttons' own padding, so the heart lines up
		   with the text above it */
		margin-left: -8px;
	}

	/* heart, comments and add emoji: an icon and a count, no box until you
	   point at one. (Two classes, to outrank the theme's .tk .tk-plain.) */
	.social .act {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 38px;
		min-width: 38px;
		justify-content: center;
		margin: 0;
		padding: 0 10px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: var(--ink-soft);
		font: 18px/1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			color 140ms ease,
			background 140ms ease;
	}

	.act:hover,
	.act:focus-visible {
		background: #fdf1dc;
		color: var(--ink);
	}

	.icon {
		flex: none;
		width: 22px;
		height: 22px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.icon .dot {
		fill: currentColor;
		stroke: none;
	}

	.n {
		font-variant-numeric: tabular-nums;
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

	/* the comments button stays lit while its comments are open in the pane */
	.comments.on,
	.add.on {
		background: #fdebc9;
		color: #8a5a22;
	}

	.sep {
		width: 2px;
		height: 20px;
		margin: 0 4px;
		border-radius: 1px;
		background: #f3e3c4;
	}

	/* ---- used emoji ---- */
	.social .chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 32px;
		margin: 0;
		padding: 0 11px;
		border: 2px solid #f3e3c4;
		border-radius: 999px;
		background: #fffaf1;
		color: var(--ink-soft);
		font: 16px/1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		text-decoration: none;
		cursor: var(--cursor-hand, pointer);
		transition:
			border-color 140ms ease,
			background 140ms ease;
		animation: chip-in 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.chip:hover {
		border-color: #e9cf9f;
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

	/* the system's colour emoji, not the site's hand-drawn font */
	.emoji {
		font-size: 16px;
		line-height: 1;
		font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
	}

	/* ---- the picker ---- */
	/* a little pill that pops up above the add button */
	.picker-anchor {
		position: relative;
	}

	.picker {
		position: absolute;
		bottom: calc(100% + 6px);
		left: 0;
		z-index: 3;
		display: flex;
		gap: 2px;
		padding: 5px;
		border: 2px solid #f3e3c4;
		border-radius: 999px;
		background: #fffdf8;
		box-shadow: 0 8px 20px rgb(120 80 30 / 0.14);
		transform-origin: bottom left;
		animation: picker-in 180ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	@keyframes picker-in {
		from {
			opacity: 0;
			transform: translateY(4px) scale(0.9);
		}
	}

	.picker .choice {
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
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

	.choice .emoji {
		font-size: 20px;
	}

	.choice:hover,
	.choice:focus-visible {
		transform: scale(1.15);
		background: #fff3dd;
	}

	.choice.on {
		background: #fdebc9;
	}

	@media (prefers-reduced-motion: reduce) {
		.icon.pop,
		.chip,
		.picker,
		.choice,
		.act {
			animation: none;
			transition: none;
		}
	}
</style>
