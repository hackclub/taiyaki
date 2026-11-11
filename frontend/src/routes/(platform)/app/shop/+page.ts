import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// The shop only exists as a window on the dashboard (items too: see
// [itemId]/+page.ts). This keeps old links and bookmarks working.
export const load: PageLoad = () => {
	redirect(307, '/app?window=shop');
};
