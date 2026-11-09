import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Linking Hackatime happens in a window on the dashboard. This keeps old links and
// bookmarks working.
export const load: PageLoad = ({ params }) => {
	redirect(307, `/app?window=hackatime&project=${params.id}`);
};
