import type { Handle } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

// The admin app is part of the platform, which stays hidden until launch:
// every request 404s unless PLATFORM_ENABLED=true (same flag as the frontend).
export const handle: Handle = async ({ event, resolve }) => {
	if (env.PLATFORM_ENABLED !== 'true') {
		return new Response('Not found', { status: 404 });
	}
	return resolve(event);
};
