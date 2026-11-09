import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// A project opens in a window on the dashboard. This keeps links from the
// edit, Hackatime and ship pages (and old bookmarks) working. Those pages
// still live under /app/projects/[id]/….
export const load: PageLoad = ({ params }) => {
	redirect(307, `/app?window=project&project=${params.id}`);
};
