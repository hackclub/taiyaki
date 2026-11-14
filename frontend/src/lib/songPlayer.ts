// Plays the song of the day through YouTube's or Spotify's own embedded
// player, and reports when it's playing so the CD can spin. Both services
// require their player to stay visible (YouTube: at least 200×200), so the
// CD opens a panel with the real player in it rather than hiding it.

type Provider = 'youtube' | 'spotify';

export interface SongPlayer {
	destroy(): void;
}

// The two players' JavaScript APIs, as far as we use them.
interface YouTubePlayer {
	playVideo(): void;
	destroy(): void;
}
interface YouTubeApi {
	Player: new (
		el: HTMLElement,
		options: {
			width: number;
			height: number;
			videoId: string;
			playerVars?: Record<string, number>;
			events?: {
				onReady?: (e: { target: YouTubePlayer }) => void;
				onStateChange?: (e: { data: number }) => void;
				onError?: () => void;
			};
		}
	) => YouTubePlayer;
	PlayerState: { PLAYING: number };
}
interface SpotifyController {
	play(): void;
	destroy(): void;
	addListener(event: 'ready', cb: () => void): void;
	addListener(event: 'playback_update', cb: (e: { data: { isPaused: boolean } }) => void): void;
}
interface SpotifyApi {
	createController(
		el: HTMLElement,
		options: { uri: string; width: string | number; height: number },
		cb: (controller: SpotifyController) => void
	): void;
}

declare global {
	interface Window {
		YT?: YouTubeApi;
		onYouTubeIframeAPIReady?: () => void;
		onSpotifyIframeApiReady?: (api: SpotifyApi) => void;
	}
}

const LOAD_TIMEOUT_MS = 15000;
export const PLAYER_WIDTH = 280;
// YouTube's minimum is 200×200; Spotify's compact player is 152 tall.
const YOUTUBE_HEIGHT = 200;
const SPOTIFY_HEIGHT = 152;

function addScript(src: string, reject: (err: Error) => void) {
	const script = document.createElement('script');
	script.src = src;
	script.async = true;
	script.onerror = () => {
		script.remove();
		reject(new Error(`Couldn't load ${src}`));
	};
	document.head.append(script);
	setTimeout(() => reject(new Error(`Timed out loading ${src}`)), LOAD_TIMEOUT_MS);
}

// Each API loads once per page. A failed load is forgotten so the next click
// can try again.
let youtubeApi: Promise<YouTubeApi> | null = null;
function loadYouTube(): Promise<YouTubeApi> {
	if (!youtubeApi) {
		youtubeApi = new Promise<YouTubeApi>((resolve, reject) => {
			if (window.YT?.Player) return resolve(window.YT);
			const previous = window.onYouTubeIframeAPIReady;
			window.onYouTubeIframeAPIReady = () => {
				previous?.();
				if (window.YT) resolve(window.YT);
			};
			addScript('https://www.youtube.com/iframe_api', reject);
		});
		youtubeApi.catch(() => (youtubeApi = null));
	}
	return youtubeApi;
}

let spotifyApi: Promise<SpotifyApi> | null = null;
function loadSpotify(): Promise<SpotifyApi> {
	if (!spotifyApi) {
		spotifyApi = new Promise<SpotifyApi>((resolve, reject) => {
			window.onSpotifyIframeApiReady = resolve;
			addScript('https://open.spotify.com/embed/iframe-api/v1', reject);
		});
		spotifyApi.catch(() => (spotifyApi = null));
	}
	return spotifyApi;
}

/**
 * Puts the player into `target` (which the player replaces with its iframe)
 * and starts it. The open click is the user gesture, so browsers let it play
 * with sound; if one doesn't, the player's own play button still works.
 */
export async function createSongPlayer(
	song: { provider: Provider; embedId: string },
	target: HTMLElement,
	onPlaying: (playing: boolean) => void
): Promise<SongPlayer> {
	if (song.provider === 'youtube') {
		const YT = await loadYouTube();
		const player = new YT.Player(target, {
			width: PLAYER_WIDTH,
			height: YOUTUBE_HEIGHT,
			videoId: song.embedId,
			playerVars: { autoplay: 1, playsinline: 1, rel: 0 },
			events: {
				onReady: (e) => e.target.playVideo(),
				onStateChange: (e) => onPlaying(e.data === YT.PlayerState.PLAYING)
			}
		});
		return { destroy: () => player.destroy() };
	}

	const IFrameAPI = await loadSpotify();
	return new Promise<SongPlayer>((resolve) => {
		IFrameAPI.createController(
			target,
			{ uri: `spotify:track:${song.embedId}`, width: '100%', height: SPOTIFY_HEIGHT },
			(controller) => {
				controller.addListener('ready', () => controller.play());
				controller.addListener('playback_update', (e) => onPlaying(!e.data.isPaused));
				resolve({ destroy: () => controller.destroy() });
			}
		);
	});
}
