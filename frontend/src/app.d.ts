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
				| 'shop'
				| 'refer'
				| 'new-project'
				| 'project'
				| 'edit'
				| 'hackatime'
				| 'ship'
				| 'profile'
				| 'community';
			// Which project the project, edit, hackatime and ship windows show.
			projectId?: number;
			// Which step the ship window is on.
			step?: 'presubmit' | 'project' | 'personal' | 'integrity' | 'finish';
		}
		// interface Platform {}
	}
}

export {};
