// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			// Which dashboard window is open. Set with pushState so the back
			// button closes it.
			window?:
				| 'projects'
				| 'guides'
				| 'guide'
				| 'faq'
				| 'shop'
				| 'shop-item'
				| 'explore'
				| 'view-project'
				| 'refer'
				| 'new-project'
				| 'project'
				| 'edit'
				| 'hackatime'
				| 'ship'
				| 'profile'
				| 'community'
				| 'jam'
				| 'crew';
			// Which project the project, edit, hackatime, ship and view-project
			// windows show.
			projectId?: number;
			// Which item the shop-item window shows.
			itemId?: number;
			// Set when the shop-item window was opened from the shop window, so
			// "back to shop" can step back to it instead of stacking a new one.
			fromShop?: boolean;
			// Which guide the guide window shows.
			guideId?: number;
			// The invite code a crew link carried (/app?window=crew&code=…),
			// so the crew window can show that crew before you join it.
			crewCode?: string;
			// Which step the ship window is on.
			step?: 'presubmit' | 'project' | 'personal' | 'finish';
			// Which step an onboarding page is on (0 is the first). Set with a
			// shallow goto so the browser's back button goes back a step instead
			// of leaving onboarding.
			onboardingStep?: number;
		}
		// interface Platform {}
	}
}

export {};
