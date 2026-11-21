import { writable } from 'svelte/store';
import { api } from '#lib/api/index.ts';

const STREAK_REFRESH_KEY = 'streak:last-refresh';
const STREAK_REFRESH_COOLDOWN_MS = 30 * 60 * 1000;

// Matches DISPLAY_NAME_MAX_LENGTH in backend/src/user/display-name.ts.
export const DISPLAY_NAME_MAX_LENGTH = 24;

interface UserCache {
	// the name everyone sees: your own display name, else your Slack name
	userName: string;
	// the display name you set in your profile, or null to use the Slack name
	customDisplayName: string | null;
	// what shows when you haven't set one: Slack display name, else first name
	fallbackName: string | null;
	// your Slack profile picture (via Cachet), or null without a linked Slack
	avatarUrl: string | null;
	referralCode: string;
	roles: string[];
	currentStreak: number;
	longestStreak: number;
	agedOut: boolean;
	loaded: boolean;
}

const store = writable<UserCache>({
	userName: '',
	customDisplayName: null,
	fallbackName: null,
	avatarUrl: null,
	referralCode: '',
	roles: [],
	currentStreak: 0,
	longestStreak: 0,
	agedOut: false,
	loaded: false,
});

let fetchPromise: Promise<void> | null = null;

export const userStore = {
	subscribe: store.subscribe,
	async load() {
		// If already loaded, skip
		let current: UserCache | undefined;
		store.subscribe(v => current = v)();
		if (current?.loaded) return;

		// Deduplicate concurrent calls
		if (!fetchPromise) {
			fetchPromise = (async () => {
				const [userRes, referralRes] = await Promise.all([
					api.GET('/api/user/auth/me') as Promise<{ data?: Record<string, any> }>,
					api.GET('/api/user/auth/referral-code'),
				]);

				const customDisplayName = (userRes.data?.displayName as string | null | undefined) || null;
				const slackDisplayName = userRes.data?.slackDisplayName as string | null | undefined;
				// The Slack name needs the backend's Slack token; without one (like
				// local dev) fall back to the first name from Hack Club Auth.
				const firstName = userRes.data?.firstName as string | null | undefined;
				const fallbackName =
					slackDisplayName || (firstName && firstName !== 'Temporary' ? firstName : null) || null;

				store.set({
					userName: customDisplayName || fallbackName || 'you',
					customDisplayName,
					fallbackName,
					avatarUrl: (userRes.data?.avatarUrl as string | null | undefined) || null,
					referralCode: referralRes.data?.referralCode ?? '',
					roles: (userRes.data?.roles as string[]) ?? [],
					currentStreak: (userRes.data?.currentStreak as number) ?? 0,
					longestStreak: (userRes.data?.longestStreak as number) ?? 0,
					agedOut: Boolean(userRes.data?.agedOut),
					loaded: true,
				});
			})();
		}

		await fetchPromise;
	},
	// After the profile window saves a new display name, so the sign and the
	// window title update without a reload.
	setDisplayName(customDisplayName: string | null, displayName: string | null) {
		store.update((s) => ({
			...s,
			customDisplayName,
			userName: customDisplayName || displayName || s.fallbackName || 'you',
		}));
	},
	// Triggers a server-side refresh against Hackatime for today's UTC bucket,
	// then patches the cached streak so the dashboard reflects in-progress
	// coding without a full page reload. Gated client-side to once per 30 min
	// so SPA re-mounts and multi-tab opens don't fan out into duplicate POSTs;
	// server-side also enforces a 30-min cooldown as defense in depth.
	async refreshStreak() {
		try {
			const last = Number(localStorage.getItem(STREAK_REFRESH_KEY)) || 0;
			if (Date.now() - last < STREAK_REFRESH_COOLDOWN_MS) return;
		} catch { /* localStorage unavailable — fall through to fetch */ }

		const res = await api.POST('/api/streaks/refresh', {});
		if (res.data) {
			try { localStorage.setItem(STREAK_REFRESH_KEY, String(Date.now())); } catch { /* ignore */ }
			store.update((s) => ({
				...s,
				currentStreak: res.data!.currentStreak,
				longestStreak: res.data!.longestStreak,
			}));
		}
	},
};
