// Fraud review happens in Robert, Telescreen's YSWS review desk (Joe's
// successor). Telescreen's `by-slug` route finds the event from its slug, so a
// link needs only the Robert project id stored in `project.joeProjectId`.
export const ROBERT_EVENT_SLUG = 'taiyaki';

/** Telescreen page for a Robert project, or null until the project has been sent there. */
export function robertProjectUrl(robertProjectId: string | null | undefined): string | null {
	return robertProjectId
		? `https://telescreen.hackclub.com/robert/by-slug/${ROBERT_EVENT_SLUG}/projects/${encodeURIComponent(robertProjectId)}`
		: null;
}
