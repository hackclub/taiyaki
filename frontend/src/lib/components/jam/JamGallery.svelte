<script lang="ts">
	import { untrack } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import StarRating from './StarRating.svelte';
	import JamGamePage from './JamGamePage.svelte';
	import { makers as maker, paper } from './jam-game.ts';

	type Status = components['schemas']['JamStatus'];
	type Entry = components['schemas']['JamGalleryEntry'];
	type Stars = components['schemas']['JamStars'];
	type Category = keyof Stars;

	// The jam gallery: a shelf of every entered game, each a big screenshot
	// with its title and maker. Opening one shows it large, with its play
	// button, links and (while voting, for people who entered) the three star
	// ratings, plus previous/next to work through the shelf. During voting
	// the games you haven't rated come first. In demo mode (?jamdemo, see
	// JamWindow.svelte) stars are kept in the page and never sent.
	let {
		entries,
		status,
		demo = false,
		openWindow,
		when,
	}: {
		entries: Entry[];
		status: Status;
		demo?: boolean;
		openWindow: (e: MouseEvent, state: App.PageState) => void;
		when: (iso: string | undefined) => string;
	} = $props();

	const CATEGORIES: { key: Category; label: string }[] = [
		{ key: 'fun', label: 'fun' },
		{ key: 'art', label: 'art' },
		{ key: 'theme', label: 'theme' },
	];

	const phase = $derived(status.phase);
	const voting = $derived(phase === 'voting');
	const canRate = $derived(voting && status.participant);

	// The shelf's order is fixed when the entries load, so a game doesn't jump
	// to the back the moment you rate it. While voting: unrated first, then
	// rated, then your own. Otherwise the server's order (shuffled per person).
	const order = $derived.by(() => {
		const list = entries;
		return untrack(() => {
			if (!voting) return list;
			const rank = (e: Entry) => (e.mine ? 2 : e.myVote ? 1 : 0);
			return [...list].sort((a, b) => rank(a) - rank(b));
		});
	});

	let focusedId = $state<number | null>(null);
	const focusedIndex = $derived(order.findIndex((e) => e.entryId === focusedId));
	const focused = $derived(focusedIndex >= 0 ? order[focusedIndex] : null);

	// ratings picked on an entry that hasn't got all three yet, by entry id
	let drafts = $state<Record<number, Partial<Stars>>>({});
	let saving = $state<Record<number, boolean>>({});
	let errors = $state<Record<number, string>>({});

	const rated = $derived(entries.filter((e) => e.myVote).length);
	const toRate = $derived(entries.filter((e) => !e.mine).length);

	let focusView = $state<HTMLElement>();

	function open(entry: Entry) {
		focusedId = entry.entryId;
	}

	function step(by: number) {
		if (focusedIndex < 0 || order.length === 0) return;
		focusedId = order[(focusedIndex + by + order.length) % order.length].entryId;
	}

	// back to the top of the window (title and tabs included) whenever a
	// different game opens
	$effect(() => {
		if (focusedId === null || !focusView) return;
		(focusView.closest('.jam-window') ?? focusView).scrollIntoView({ block: 'start' });
	});

	function onkeydown(e: KeyboardEvent) {
		if (focusedId === null || e.defaultPrevented) return;
		if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
		if (e.key === 'ArrowRight') step(1);
		else if (e.key === 'ArrowLeft') step(-1);
		else if (e.key === 'Escape') focusedId = null;
		else return;
		e.preventDefault();
	}

	function errorText(e: unknown, fallback: string) {
		const message = (e as { message?: string | string[] } | undefined)?.message;
		return Array.isArray(message) ? message.join(', ') : (message ?? fallback);
	}

	function starsFor(entry: Entry): Partial<Stars> {
		return { ...(entry.myVote ?? {}), ...(drafts[entry.entryId] ?? {}) };
	}

	// A vote needs all three categories. Until then picks are kept here; once
	// all three are in, every change saves straight away.
	async function rate(entry: Entry, key: Category, value: number) {
		const next = { ...starsFor(entry), [key]: value };
		drafts[entry.entryId] = next;
		if (next.fun === undefined || next.art === undefined || next.theme === undefined) return;
		const stars = { fun: next.fun, art: next.art, theme: next.theme };
		delete errors[entry.entryId];
		if (demo) {
			entry.myVote = stars;
			delete drafts[entry.entryId];
			return;
		}
		saving[entry.entryId] = true;
		const { data, error } = await api.PUT('/api/jam/entries/{entryId}/vote', {
			params: { path: { entryId: entry.entryId } },
			body: stars,
		});
		saving[entry.entryId] = false;
		if (data) {
			entry.myVote = data.myVote ?? null;
			delete drafts[entry.entryId];
		} else {
			errors[entry.entryId] = errorText(error, "Your vote didn't save. Try again.");
		}
	}

	async function clearVote(entry: Entry) {
		delete drafts[entry.entryId];
		if (!entry.myVote) return;
		if (demo) {
			entry.myVote = null;
			return;
		}
		saving[entry.entryId] = true;
		const { data, error } = await api.DELETE('/api/jam/entries/{entryId}/vote', {
			params: { path: { entryId: entry.entryId } },
		});
		saving[entry.entryId] = false;
		if (data) entry.myVote = null;
		else errors[entry.entryId] = errorText(error, "Your vote couldn't be taken back. Try again.");
	}

</script>

<svelte:window {onkeydown} />

{#snippet cover(entry: Entry, big: boolean)}
	{#if entry.project.screenshotUrl}
		<img
			src={entry.project.screenshotUrl}
			alt={big ? `Screenshot of ${entry.project.projectTitle}` : ''}
			class="cover-img"
			loading={big ? 'eager' : 'lazy'}
		/>
	{:else}
		<div class="cover-paper" style:--paper={paper(entry)} aria-hidden="true">
			<span>{entry.project.projectTitle}</span>
		</div>
	{/if}
{/snippet}

{#snippet playIcon()}
	<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.8v12.4a1 1 0 0 0 1.52.85l9.6-6.2a1 1 0 0 0 0-1.7l-9.6-6.2a1 1 0 0 0-1.52.85z" /></svg>
{/snippet}

{#if focused}
	{@const entry = focused}
	{@const stars = starsFor(entry)}
	{@const done = !!entry.myVote && !drafts[entry.entryId]}
	<section class="focus" bind:this={focusView} aria-label={entry.project.projectTitle}>
		<nav class="focus-bar" aria-label="Games">
			<button type="button" class="tk-button--ghost back" onclick={() => (focusedId = null)}>← all games</button>
			<span class="count tk-muted">game {focusedIndex + 1} of {order.length}</span>
			<span class="arrows">
				<button type="button" class="tk-button--ghost" aria-label="Previous game" onclick={() => step(-1)}>←</button>
				<button type="button" class="tk-button--ghost" aria-label="Next game" onclick={() => step(1)}>→</button>
			</span>
		</nav>

		<JamGamePage {entry} {demo} {openWindow}>
				{#if entry.mine}
					<p class="tk-card side-note">
						{entry.authors.length > 1 ? "This is your team's game" : 'This is your game'}, so you can't rate it.
						Everyone else can!
					</p>
				{:else if canRate || (!voting && entry.myVote)}
					<div class="tk-card vote" aria-busy={saving[entry.entryId] ?? false}>
						<h3>{voting ? 'your stars' : 'your stars (voting is over)'}</h3>
						{#each CATEGORIES as c (c.key)}
							<StarRating
								label={c.label}
								value={stars[c.key] ?? null}
								disabled={!voting}
								onchange={(n) => rate(entry, c.key, n)}
							/>
						{/each}
						<p class="vote-state" aria-live="polite">
							{#if saving[entry.entryId]}
								saving…
							{:else if errors[entry.entryId]}
								<span class="err" role="alert">{errors[entry.entryId]}</span>
							{:else if done}
								saved
								{#if voting}<button type="button" class="link tk-plain" onclick={() => clearVote(entry)}>clear</button>{/if}
							{:else if drafts[entry.entryId]}
								rate all three to save
							{:else}
								pick 1–5 stars for each
							{/if}
						</p>
						{#if voting && done && order.length > 1}
							<button type="button" class="tk-button next" onclick={() => step(1)}>next game →</button>
						{/if}
					</div>
				{:else if voting}
					<p class="tk-card side-note">Only people who entered a game can vote, but you can play them all.</p>
				{:else if phase === 'before' || phase === 'submissions'}
					<p class="tk-card side-note">Voting opens {when(status.dates.submissionsClose)}.</p>
				{/if}
		</JamGamePage>
	</section>
{:else}
	<section class="shelf">
		{#if phase === 'before' || phase === 'submissions'}
			<p class="note tk-card">
				Voting opens when submissions close, {when(status.dates.submissionsClose)}. Have a look around until then!
			</p>
		{:else if voting && !status.participant}
			<p class="note tk-card">Only people who entered a game can vote, but you can play them all.</p>
		{:else if voting}
			<div class="note tk-card progress">
				<p>
					Rate each game 1–5 in fun, art and theme. You can change your stars until {when(status.dates.votingEnd)}.
				</p>
				<p class="tally">
					<strong>{rated}</strong> of {toRate} rated
					<span class="bar" aria-hidden="true"
						><span style:width="{toRate ? (rated / toRate) * 100 : 0}%"></span></span
					>
				</p>
			</div>
		{/if}

		{#if entries.length === 0}
			<p class="tk-onSky empty">No games entered yet. They'll show up here once people enter.</p>
		{:else}
			<ul class="games">
				{#each order as entry (entry.entryId)}
					<li>
						<a
							class="tk-tile game"
							class:done={!!entry.myVote}
							href="/app?window=jam"
							onclick={(e) => {
								if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
								e.preventDefault();
								open(entry);
							}}
						>
							<span class="game-cover">
								{@render cover(entry, false)}
								{#if entry.project.playableUrl}<span class="play-badge">{@render playIcon()}</span>{/if}
							</span>
							<span class="game-body">
								<span class="name" title={entry.project.projectTitle}>{entry.project.projectTitle}</span>
								<span class="maker">by {maker(entry)}</span>
								{#if entry.mine}
									<span class="tk-tag tk-tag--grass">your game</span>
								{:else if entry.myVote}
									<span class="tk-tag tk-tag--grass">rated</span>
								{:else}
									<!-- keeps the tag's room, so every card is the same height -->
									<span class="tk-tag tag-space" aria-hidden="true">rated</span>
								{/if}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	/* ---------- the shelf ---------- */
	.note {
		margin-bottom: 28px;
	}

	.progress p {
		margin: 0;
	}

	.tally {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 10px !important;
		font-size: 19px;
		font-variant-numeric: tabular-nums;
	}

	/* a pencil-thin track that fills in tan as you rate */
	.bar {
		flex: 1;
		height: 10px;
		max-width: 260px;
		overflow: hidden;
		border-radius: 6px 5px 6px 7px;
		background: #f1e6d2;
	}

	.bar span {
		display: block;
		height: 100%;
		background: #e1a640;
		transition: width 320ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.empty {
		font-size: 20px;
	}

	.games {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
		gap: 30px 26px;
		margin: 0;
		padding: 0 0 8px;
		list-style: none;
	}

	.games li {
		display: flex;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.game {
		flex: 1;
		/* never wider than its column, however long the name */
		min-width: 0;
		cursor: var(--cursor-hand);
	}

	.game:focus-visible {
		outline: 3px dashed var(--ink);
		outline-offset: 6px;
	}

	/* the screenshot, inset in the card like the theme's tile covers */
	.game-cover {
		position: relative;
		display: block;
		aspect-ratio: 16 / 10;
		margin: 14px 14px 0;
		overflow: hidden;
		border-radius: 8px 6px 7px 9px / 7px 9px 6px 8px;
		background: var(--sky-pale);
	}

	/* rated games step back a little so the unrated ones read first */
	.game.done .game-cover {
		opacity: 0.72;
	}

	.cover-img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 380ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.game:hover .cover-img {
		transform: scale(1.04);
	}

	/* a game with no screenshot: its title set on warm paper */
	.cover-paper {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		padding: 10%;
		box-sizing: border-box;
		background: var(--paper);
		text-align: center;
	}

	.cover-paper span {
		font: clamp(20px, 2.2vw, 30px) / 1.05 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #8a6435;
		text-wrap: balance;
	}

	.play-badge {
		position: absolute;
		right: 10px;
		bottom: 10px;
		display: grid;
		place-items: center;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		background: #fff;
		box-shadow: -3px 3px 0 rgb(0 0 0 / 0.12);
		transition: transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.play-badge svg {
		width: 20px;
		height: 20px;
		margin-left: 2px;
		fill: var(--grass-deep);
	}

	.game:hover .play-badge {
		transform: scale(1.12);
	}

	.game-body {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		padding: 14px 18px 18px;
	}

	/* one line on every card, so the cards in a row match; a name too long
	   for it fades out at the card's edge (the full name is in the title) */
	.name {
		display: block;
		width: 100%;
		overflow: hidden;
		white-space: nowrap;
		font: 24px / 1.2 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--ink);
		mask-image: linear-gradient(to right, #000 calc(100% - 2.5em), transparent);
	}

	.maker {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 17px;
		color: var(--text-muted, var(--ink));
	}

	.game-body .tk-tag {
		margin-top: 8px;
	}

	.tag-space {
		visibility: hidden;
	}

	/* ---------- one game (the page itself is JamGamePage) ---------- */
	.focus-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 22px;
	}

	.focus-bar :global(button) {
		margin: 0;
	}

	.count {
		font-size: 18px;
		font-variant-numeric: tabular-nums;
	}

	.arrows {
		display: flex;
		gap: 10px;
	}

	.vote {
		display: grid;
		gap: 6px;
	}

	.vote h3 {
		margin: 0 0 4px;
	}

	.vote-state {
		min-height: 1.4em;
		margin: 6px 0 0;
		font-size: 17px;
		color: var(--ink);
	}

	.err {
		color: var(--danger);
	}

	.next {
		justify-self: start;
		margin: 8px 0 0;
	}

	.side-note {
		margin: 0;
	}

	/* a text button, not the theme's drawn box */
	.link {
		margin: 0 0 0 8px;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		color: var(--text-accent);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: var(--cursor-hand);
	}

	@media (prefers-reduced-motion: reduce) {
		.cover-img,
		.play-badge,
		.bar span {
			transition: none;
		}

		.game:hover .cover-img,
		.game:hover .play-badge {
			transform: none;
		}
	}
</style>
