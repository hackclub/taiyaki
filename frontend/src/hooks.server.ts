import type { Handle } from '@sveltejs/kit/hooks';

// SvelteKit preloads each page's JS and CSS but not its fonts. Text waits for
// the two Taiyaki files (font-display: block in $lib/fonts.css) and every page
// uses them, so they go out with the HTML. Judson is only a fallback for
// missing characters and stays lazy.
const TAIYAKI_FONT = /\/taiyaki(-outline)?\.woff2$/;

export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		preload: (asset) => asset.type !== 'font' || TAIYAKI_FONT.test(asset.filename),
	});
