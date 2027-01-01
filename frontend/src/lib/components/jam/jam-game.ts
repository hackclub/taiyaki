import type { components } from '#lib/api/index.ts';

type Entry = components['schemas']['JamGalleryEntry'];

// The jam's theme, revealed at kickoff. Only shown once the jam's started
// (the info tab's hover and the "your entry" tab), but it's in the page's
// code, so anyone digging through the site's files could find it early.
export const JAM_THEME = 'better together';

// Games without a screenshot get a cover of their own: their title on one of
// the platform's warm paper colours, picked from the entry so it stays the
// same every visit.
const PAPERS = ['#f6dfb4', '#f3d2c1', '#dcebd0', '#d7e8f4', '#efe0f2', '#f8e6a8'];
export const paper = (entry: Entry) => PAPERS[Math.abs(entry.entryId) % PAPERS.length];

// a team's names in order, the person who entered it first leading
export const makers = (entry: Entry) =>
	new Intl.ListFormat('en', { type: 'conjunction' }).format(
		entry.authors.map((a) => a.displayName ?? 'a taiyaki bean')
	);
