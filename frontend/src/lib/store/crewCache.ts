import { writable } from 'svelte/store';
import { api, type components } from '#lib/api/index.ts';
import { CREW_DEMO, demoMe } from '#lib/components/crew/crew-demo.ts';

// ?crewdemo: made-up crews, kept in the page. DEV is false in a production
// build, which then leaves out crew-demo.ts.
const DEMO = import.meta.env.DEV && CREW_DEMO;

export type CrewMe = components['schemas']['CrewMeResponse'];

// The signed-in user's crew (GET /api/crew/me), shared by the dashboard's
// crew tile and the crew window, so joining in the window updates the tile.
// Every crew action returns the same shape, so set() takes its result.
const store = writable<CrewMe | null>(null);

let loading: Promise<void> | null = null;

export const crewStore = {
	subscribe: store.subscribe,

	set(data: CrewMe) {
		store.set(data);
	},

	/** Loads it once; pass force to refetch (the tile's poll, opening the window). */
	async load(force = false) {
		if (DEMO) return store.set(demoMe());
		if (loading && !force) return loading;
		loading = api
			.GET('/api/crew/me')
			.then(({ data }) => {
				if (data) store.set(data);
			})
			.catch(() => {});
		return loading;
	},
};

// An invite link (/app?window=crew&code=…) opened before signing in, or
// before onboarding is done, would lose its code in the redirect. So the
// code is kept here until the dashboard can open it.
const INVITE_KEY = 'crew.pendingInvite';

export function rememberCrewInvite(url: { searchParams: { get(name: string): string | null } }) {
	const code = url.searchParams.get('code')?.trim();
	if (url.searchParams.get('window') !== 'crew' || !code) return;
	try {
		localStorage.setItem(INVITE_KEY, code.slice(0, 16));
	} catch {
		// storage blocked: the link still works when already signed in
	}
}

/** The kept invite code, if any, forgetting it. */
export function takeCrewInvite(): string | null {
	try {
		const code = localStorage.getItem(INVITE_KEY);
		localStorage.removeItem(INVITE_KEY);
		return code;
	} catch {
		return null;
	}
}

/**
 * An API error's message for the user. The crew API writes them as sentences
 * meant to be shown. The backend sends them in `error`, as a list for
 * validation errors (the first is enough); `message` is Nest's own shape.
 */
export function errorText(body: unknown, fallback: string): string {
	const { error, message } = (body ?? {}) as { error?: unknown; message?: unknown };
	for (const text of [error, message].map((e) => (Array.isArray(e) ? e[0] : e))) {
		if (typeof text === 'string' && text) return text;
	}
	return fallback;
}
