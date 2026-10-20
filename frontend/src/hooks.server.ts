import type { Handle } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

// Until launch, only the RSVP landing (/, /api/rsvp, /api/slack/events) is
// public. Every page under routes/(platform) 404s unless PLATFORM_ENABLED=true,
// so the platform can be built and deployed without anyone stumbling onto it.
const platformEnabled = () => env.PLATFORM_ENABLED === 'true';

// app.html wraps the platform's loading screen and analytics in
// <!-- platform-only --> markers; pages outside the platform drop what's
// between them. The markers themselves stay: SvelteKit warns when a
// transform removes comments, since Svelte uses them for hydration.
const PLATFORM_ONLY = /(<!-- platform-only -->)[\s\S]*?(<!-- \/platform-only -->)/g;

export const handle: Handle = async ({ event, resolve }) => {
	const isPlatform = event.route.id?.startsWith('/(platform)') ?? false;
	if (isPlatform && !platformEnabled()) {
		return new Response('Not found', { status: 404 });
	}

	return resolve(event, {
		transformPageChunk: isPlatform ? undefined : ({ html }) => html.replace(PLATFORM_ONLY, '$1$2')
	});
};
