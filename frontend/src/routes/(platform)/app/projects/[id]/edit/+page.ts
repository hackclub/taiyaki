import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Editing a project happens in a window on the dashboard. This keeps old links and
// bookmarks working.
export const load: PageLoad = ({ params }) => {
	redirect(307, `/app?window=edit&project=${params.id}`);
};
