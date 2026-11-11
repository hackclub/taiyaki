import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// A shop item opens in a window on the dashboard. This keeps old links and
// bookmarks working.
export const load: PageLoad = ({ params }) => {
	redirect(307, `/app?window=shop-item&item=${encodeURIComponent(params.itemId)}`);
};
