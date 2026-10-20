import type { PageLoad } from './$types';
import { api } from '$lib/api';

// `null` means the fetch failed, as opposed to there being no events.
export const load: PageLoad = async ({ fetch }) => {
	try {
		const { data } = await api.GET('/api/community-events', { fetch });
		return { communityEvents: data ?? null };
	} catch {
		return { communityEvents: null };
	}
};
