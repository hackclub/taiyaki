<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { components } from '#lib/api/index.ts';
	import { makers, paper } from './jam-game.ts';
	import Markdown from '../announcements/Markdown.svelte';

	type Entry = components['schemas']['JamGalleryEntry'];

	// One game as everyone sees it: the big cover with its play button, then
	// the title, makers, description and links. The gallery opens games in
	// this, and the "your entry" tab shows your own game in it. Anything passed
	// as children (the star ratings, a note) goes under the links.
	let {
		entry,
		demo = false,
		openWindow,
		children,
	}: {
		entry: Entry;
		demo?: boolean;
		openWindow: (e: MouseEvent, state: App.PageState) => void;
		children?: Snippet;
	} = $props();
</script>

<div class="page">
	<div class="page-body">
		<div class="stage-cover">
			{#if entry.project.screenshotUrl}
				<img
					src={entry.project.screenshotUrl}
					alt="Screenshot of {entry.project.projectTitle}"
					class="cover-img"
				/>
			{:else}
				<div class="cover-paper" style:--paper={paper(entry)} aria-hidden="true">
					<span>{entry.project.projectTitle}</span>
				</div>
			{/if}
			{#if entry.project.playableUrl}
				<a
					class="play-big"
					href={entry.project.playableUrl}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="Play {entry.project.projectTitle} (opens in a new tab)"
					><svg viewBox="0 0 24 24" aria-hidden="true"
						><path
							d="M8.5 5.8v12.4a1 1 0 0 0 1.52.85l9.6-6.2a1 1 0 0 0 0-1.7l-9.6-6.2a1 1 0 0 0-1.52.85z"
						/></svg
					></a
				>
			{/if}
		</div>

		<div class="side">
			<h2 class="game-title">{entry.project.projectTitle}</h2>
			<p class="by">
				{#if entry.authors.some((a) => a.avatarUrl)}
					<span class="avatars">
						{#each entry.authors as a, i (i)}
							{#if a.avatarUrl}<img src={a.avatarUrl} alt="" class="avatar" referrerpolicy="no-referrer" />{/if}
						{/each}
					</span>
				{/if}
				by {makers(entry)}
				{#if entry.mine}<span class="tk-tag tk-tag--grass">your game</span>{/if}
			</p>
			{#if entry.project.description}
				<div class="desc"><Markdown source={entry.project.description} devlog /></div>
			{/if}

			<p class="links">
				{#if entry.project.playableUrl}
					<a class="tk-button tk-button--grass play" href={entry.project.playableUrl} target="_blank" rel="noopener noreferrer"
						>play it</a
					>
				{/if}
				{#if entry.project.repoUrl}
					<a href={entry.project.repoUrl} target="_blank" rel="noopener noreferrer">code</a>
				{/if}
				{#if !demo}
					<a
						href="/app?window=view-project&project={entry.project.projectId}"
						onclick={(e) => openWindow(e, { window: 'view-project', projectId: entry.project.projectId })}>devlogs</a
					>
				{/if}
			</p>

			{@render children?.()}
		</div>
	</div>
</div>

<style>
	/* sized by the window, not the screen: side by side when the window is
	   wide enough, stacked when it isn't */
	.page {
		container-type: inline-size;
	}

	.page-body {
		display: grid;
		grid-template-columns: minmax(0, 1.55fr) minmax(260px, 1fr);
		gap: 30px;
		align-items: start;
	}

	.stage-cover {
		position: relative;
		aspect-ratio: 16 / 10;
		overflow: hidden;
		border: 4px solid #fff;
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		background: var(--sky-pale);
		box-shadow: -9px 6px 0 var(--sky-deep);
	}

	.cover-img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	/* a game with no screenshot: its title set low on warm paper, clear of
	   the play button in the middle */
	.cover-paper {
		display: grid;
		place-items: end center;
		width: 100%;
		height: 100%;
		padding: 10% 10% 7%;
		box-sizing: border-box;
		background: var(--paper);
		text-align: center;
	}

	.cover-paper span {
		font: clamp(26px, 3.4vw, 44px) / 1.05 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #8a6435;
		text-wrap: balance;
	}

	/* the big play button sits over the screenshot */
	.play-big {
		position: absolute;
		left: 50%;
		top: 50%;
		display: grid;
		place-items: center;
		width: 84px;
		height: 84px;
		border-radius: 50%;
		background: #fff;
		box-shadow: -5px 5px 0 rgb(0 0 0 / 0.16);
		transform: translate(-50%, -50%);
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.play-big svg {
		width: 42px;
		height: 42px;
		margin-left: 5px;
		fill: var(--grass-deep);
	}

	.play-big:hover,
	.play-big:focus-visible {
		transform: translate(-50%, -50%) scale(1.1);
	}

	.play-big:focus-visible {
		outline: 3px dashed var(--ink);
		outline-offset: 4px;
	}

	/* the game's name in the brown ink, not the window headings' white
	   outline, which disappears on the paper */
	.game-title {
		margin: 0 0 6px;
		font: clamp(30px, 4cqi, 40px) / 1.05 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--ink);
		text-shadow: none;
		text-wrap: balance;
	}

	.game-title::before {
		content: none;
	}

	.by {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 10px;
		margin: 0 0 16px;
		font-size: 19px;
	}

	/* a team's pictures overlap a little, like people standing together */
	.avatars {
		display: inline-flex;
	}

	.avatars .avatar + .avatar {
		margin-left: -8px;
	}

	.avatar {
		width: 32px;
		height: 32px;
		border: 2px solid #e1b779;
		border-radius: 14%;
		object-fit: cover;
	}

	.desc {
		max-width: 62ch;
		margin: 0 0 18px;
		font-size: 19px;
		line-height: 1.4;
		color: var(--ink);
		overflow-wrap: anywhere;
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 18px;
		margin: 0 0 22px;
		font-size: 19px;
	}

	/* Lines up with the cards under it (the star ratings, or the note on your
	   own game): the theme sets cards 10px in from the left with a shadow
	   9px further left, so the button gets the same margin and offset. */
	.links .play {
		--box-shadow: -9px 6px 0 var(--grass-deep);
		margin: 0 0 0 10px;
	}

	@container (max-width: 700px) {
		.page-body {
			grid-template-columns: 1fr;
			gap: 24px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.play-big {
			transition: none;
		}

		.play-big:hover,
		.play-big:focus-visible {
			transform: translate(-50%, -50%);
		}
	}
</style>
