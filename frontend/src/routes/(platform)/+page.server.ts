import { redirect } from '@sveltejs/kit';
import { api } from '#lib/api/index.ts';
import type { PageServerLoad } from './$types';

// Signed-in people go straight to /app (which handles onboarding) before the
// landing renders, so there's no flash and no second page load.
//
// The session cookie is SameSite=Strict in production, so browsers leave it
// off when someone follows a link from another site. Then this sees no
// cookie, and the landing shows its "welcome back" box instead.
export const load: PageServerLoad = async ({ cookies }) => {
	const sessionId = cookies.get('sessionId');
	if (!sessionId) return;

	// a slow or down backend shouldn't hold up the landing
	const response = await api
		.GET('/api/user/auth/me', {
			headers: { cookie: `sessionId=${encodeURIComponent(sessionId)}` },
			signal: AbortSignal.timeout(2000)
		})
		.catch(() => null);

	if (response?.data?.hcaId) redirect(307, '/app');
};
