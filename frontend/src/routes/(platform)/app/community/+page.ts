import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Community events only exist as a window on the dashboard. This keeps old
// links and bookmarks working.
export const load: PageLoad = () => {
	redirect(307, '/app?window=community');
};
