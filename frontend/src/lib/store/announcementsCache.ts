import { writable, derived } from 'svelte/store';
import { api } from '#lib/api/index.ts';

export interface UserAnnouncement {
	announcementId: number;
	title: string;
	previewText: string;
	body: string;
	showOnOpen: boolean;
	showAsTag: boolean;
	createdAt: string;
	isRead: boolean;
}

interface AnnouncementsState {
	loaded: boolean;
	items: UserAnnouncement[];
}

const store = writable<AnnouncementsState>({ loaded: false, items: [] });

let loadPromise: Promise<void> | null = null;

export const announcements = {
	subscribe: store.subscribe,

	async load() {
		if (!loadPromise) {
			loadPromise = (async () => {
				const res = await api.GET('/api/announcements/auth' as any, {}).catch(() => null);
				const items = ((res as any)?.data as UserAnnouncement[] | undefined) ?? [];
				store.update((s) => ({ ...s, loaded: true, items }));
			})();
		}
		await loadPromise;
	},

	async markRead(id: number) {
		store.update((s) => ({
			...s,
			items: s.items.map((a) => (a.announcementId === id ? { ...a, isRead: true } : a)),
		}));
		await api
			.POST('/api/announcements/auth/{id}/read' as any, { params: { path: { id } } })
			.catch(() => {});
	},
};

// Items arrive newest-first from the API.
export const unreadCount = derived(store, (s) => s.items.filter((a) => !a.isRead).length);
