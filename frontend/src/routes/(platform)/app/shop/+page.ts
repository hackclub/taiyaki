import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// The shop only exists as a window on the dashboard. This keeps old links and
// bookmarks working. Item pages (/app/shop/[itemId]) are still full pages.
export const load: PageLoad = () => {
	redirect(307, '/app?window=shop');
};
