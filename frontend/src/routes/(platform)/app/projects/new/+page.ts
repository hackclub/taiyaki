import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// New projects are made in a window on the dashboard. This keeps old links
// and bookmarks working.
export const load: PageLoad = () => {
	redirect(307, '/app?window=new-project');
};
