import type { Picture } from '@sveltejs/enhanced-img';
import sky from '#lib/assets/hero/scene/sky.webp?w=1920;1366;1080;768&enhanced';
import grass from '#lib/assets/hero/scene/grass.webp?w=1920;1366;1080;768&enhanced';
import sign from '#lib/assets/hero/scene/sign.png?w=1920;1366;1080;768&enhanced';
import loadingGround from '#lib/assets/hero/scene/loading-ground.webp?w=1920;1366;1080;768&enhanced';

/*
  The full-screen scene art (the dashboard and the loading screen), built by
  @sveltejs/enhanced-img into AVIF and WebP at a few widths, so a phone gets a
  phone-sized file. Draw these with <enhanced:img src={...} sizes={SCENE_SIZES}>.
  The dashboard's own layers come from here too, so the app layout can fetch
  exactly the files the dashboard will pick while the loading screen is up.
*/
export { sky, grass, sign, loadingGround };

/** Every scene layer spans the screen's width. */
export const SCENE_SIZES = '100vw';

/** The dashboard's layers, which the loading screen waits for. */
export const DASHBOARD_ART = [sky, grass, sign];

function decode(srcset: string | undefined, sizes: string) {
	if (!srcset) return Promise.reject();
	const img = new Image();
	img.sizes = sizes;
	img.srcset = srcset;
	return img.decode();
}

/**
 * Downloads and decodes the file a <picture> of `pic` would show at `sizes`
 * (the AVIF, or the WebP where AVIF won't decode), so it shows at once when
 * drawn. Never rejects.
 */
export function loadPicture(pic: Picture, sizes = SCENE_SIZES): Promise<void> {
	return decode(pic.sources.avif, sizes)
		.catch(() => decode(pic.sources.webp, sizes))
		.catch(() => {});
}
