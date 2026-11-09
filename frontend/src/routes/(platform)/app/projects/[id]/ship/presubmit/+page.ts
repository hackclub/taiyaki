import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// Each ship step is shown in the dashboard's ship window. This keeps old links and
// bookmarks working.
export const load: PageLoad = ({ params }) => {
	redirect(307, `/app?window=ship&step=presubmit&project=${params.id}`);
};
