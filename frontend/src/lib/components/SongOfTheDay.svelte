<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { createSongPlayer, PLAYER_WIDTH } from '#lib/songPlayer.ts';

	type Song = components['schemas']['SongOfTheDay'];

	// The dashboard's mini CD player: today's song from the Airtable Songs of
	// the Day table (or the most recent one). Clicking the CD opens the real
	// YouTube or Spotify player beside it, and the CD spins while it plays.
	// Closing the panel stops the music.
	let song = $state<Song | null>(null);
	let open = $state(false);
	let playing = $state(false);
	let failed = $state(false);
	let mount = $state<HTMLDivElement>();

	const service = $derived(song?.provider === 'spotify' ? 'Spotify' : 'YouTube');
	const label = $derived(
		song ? `${song.title}${song.artist ? ` by ${song.artist}` : ''}` : ''
	);

	onMount(() => {
		api.GET('/api/song-of-the-day')
			.then(({ data }) => {
				song = data?.song ?? null;
			})
			.catch(() => {});
	});

	// Builds the player when the panel opens and tears it down when it closes.
	$effect(() => {
		if (!open || !song || !mount) return;
		const host = mount;
		// The player swaps this element for its iframe, so it's one we made
		// rather than one Svelte owns.
		const target = document.createElement('div');
		host.replaceChildren(target);
		failed = false;

		let cancelled = false;
		let destroy: (() => void) | null = null;
		createSongPlayer(song, target, (isPlaying) => {
			if (!cancelled) playing = isPlaying;
		})
			.then((player) => {
				if (cancelled) player.destroy();
				else destroy = () => player.destroy();
			})
			.catch(() => {
				if (!cancelled) failed = true;
			});

		return () => {
			cancelled = true;
			destroy?.();
			host.replaceChildren();
			playing = false;
		};
	});
</script>

{#if song}
	<div class="sotd" style:--player-width="{PLAYER_WIDTH}px">
		<button
			type="button"
			class="disc"
			class:playing
			onclick={() => (open = !open)}
			aria-expanded={open}
			aria-label={open ? `Close the player for ${label}` : `Play the song of the day: ${label}`}
		>
			<span class="platter">
				<span class="face">
					{#if song.coverUrl}
						<img src={song.coverUrl} alt="" referrerpolicy="no-referrer" draggable="false" />
					{/if}
				</span>
				<span class="hole" aria-hidden="true"></span>
			</span>
		</button>

		<p class="title">
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.5v8.1A2.5 2.5 0 1 0 7.5 13V6l5-1.2v4.3A2.5 2.5 0 1 0 14 11.5V1z" /></svg>
			<span>{song.title}</span>
		</p>
		{#if song.artist}
			<p class="artist">{song.artist}</p>
		{/if}

		{#if open}
			<div class="panel">
				<div class="player" class:spotify={song.provider === 'spotify'} bind:this={mount}></div>
				{#if failed}
					<p class="note">Couldn't load the {service} player.</p>
				{/if}
				<a class="note" href={song.link} target="_blank" rel="noopener noreferrer">Open on {service} ↗</a>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* top-right corner of the dashboard, over the sky and under any window */
	.sotd {
		position: absolute;
		top: clamp(12px, 2.2vw, 32px);
		right: clamp(12px, 2.2vw, 32px);
		/* above the "link Hackatime" note, which the open player can reach */
		z-index: 3;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		max-width: min(var(--player-width), calc(100vw - 24px));
	}

	/* The theme draws a box behind every button (theme.css). Here it's the
	   navbar's light brown with its darker brown outline and no shadow.
	   :global(.tk) makes these win over the theme's button rules. */
	:global(.tk) .disc {
		--box-fill: #e1b778;
		--box-shadow: 0 0 0 transparent;
		display: block;
		margin: 0;
		padding: 17px;
		border: none;
		background: none;
		font: inherit;
		cursor: var(--cursor-hand);
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	:global(.tk) .disc::before {
		/* as thick as the navbar art's outline at its usual size */
		border: 10px solid #cd9856;
		/* the theme's hand-drawn box, a little rounder than its default so the
		   thick outline still curves at the corners */
		border-radius: 14px 12px 13px 15px / 13px 15px 12px 14px;
	}

	:global(.tk) .disc:hover,
	:global(.tk) .disc:focus-visible {
		transform: scale(1.06);
	}

	:global(.tk) .disc:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 3px;
	}

	.platter {
		--size: clamp(72px, 7.5vw, 112px);
		position: relative;
		display: block;
		width: var(--size);
		height: var(--size);
	}

	/* The disc itself: a silver rim around the cover art. It always has the
	   spin animation, paused unless music is playing, so it stops where it is
	   instead of snapping back. */
	.face {
		position: absolute;
		inset: 0;
		overflow: hidden;
		border-radius: 50%;
		background: #d9dde3;
		box-shadow:
			0 0 0 3px #f4f6f8,
			0 4px 12px rgb(0 40 70 / 0.3);
		animation: spin 4s linear infinite;
		animation-play-state: paused;
	}

	.playing .face {
		animation-play-state: running;
	}

	.face img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}

	/* the center hole, which doesn't spin so the disc reads as turning */
	.hole {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 10%;
		height: 10%;
		border-radius: 50%;
		background: #e1b778;
		box-shadow:
			0 0 0 2px #f4f6f8,
			inset 0 1px 3px rgb(0 40 70 / 0.35);
		transform: translate(-50%, -50%);
	}

	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}

	.title,
	.artist {
		margin: 0;
		max-width: 100%;
		color: #fff;
		text-align: center;
		text-shadow:
			0 1px 0 #c9975a,
			0 0 6px rgb(0 40 70 / 0.45);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title {
		display: flex;
		align-items: center;
		gap: 6px;
		font: clamp(18px, 1.6vw, 26px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
	}

	.title span {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.title svg {
		flex: none;
		width: 0.8em;
		height: 0.8em;
		fill: currentColor;
		filter: drop-shadow(0 1px 0 #c9975a);
	}

	.artist {
		font: clamp(14px, 1.15vw, 19px) / 1.2 var(--font-taiyaki), var(--font-judson), Georgia, serif;
	}

	/* The player opens to the left of the CD, level with its top, so it
	   doesn't push the title and artist down or cover the sky under them. */
	.panel {
		position: absolute;
		top: 0;
		right: calc(100% + 12px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 8px;
		border-radius: 14px;
		background: #fffaf0;
		box-shadow: 0 6px 18px rgb(0 40 70 / 0.3);
	}

	/* a phone has no room beside the CD for the player, so it opens under it */
	@media (max-width: 520px) {
		.panel {
			position: static;
			margin-top: 4px;
		}
	}

	/* holds the YouTube or Spotify iframe, at its own required size */
	.player {
		width: var(--player-width);
		max-width: calc(100vw - 40px);
		min-height: 200px;
		overflow: hidden;
		border-radius: 8px;
		background: #000;
	}

	.player.spotify {
		min-height: 152px;
		background: none;
	}

	.player :global(iframe) {
		display: block;
		border: 0;
	}

	.note {
		margin: 0;
		font: 16px / 1.3 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #5b4630;
	}

	@media (prefers-reduced-motion: reduce) {
		.face {
			animation: none;
		}

		:global(.tk) .disc {
			transition: none;
		}
	}
</style>
