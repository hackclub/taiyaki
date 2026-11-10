// Client-side link checks for the ship form. Anything here is a typo the
// student can fix, so it blocks; whether the link actually loads is checked by
// the backend and can be skipped.

export type UrlKind = 'url' | 'repo';

const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
const GITHUB_REPO_ROOT = /^https?:\/\/(www\.)?github\.com\/[^/?#]+\/[^/?#]+\/?$/i;

function parses(s: string): URL | null {
	try {
		return new URL(s);
	} catch {
		return null;
	}
}

/** Why this isn't a usable link, or null if it's fine (empty counts as fine). */
export function urlFormatError(raw: string, kind: UrlKind = 'url'): string | null {
	const s = raw.trim();
	if (!s) return null;

	if (!HAS_SCHEME.test(s)) {
		// "github.com/you/game": a real link with the start left off
		const fixed = parses(`https://${s}`);
		if (fixed && fixed.hostname.includes('.')) return 'Hey, can you add https:// to the start? Links need it.';
		return "That doesn't look like a link.";
	}

	const url = parses(s);
	if (!url || !url.hostname.includes('.')) return "That doesn't look like a link.";
	if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'Links need to start with https://.';

	const github = url.hostname === 'github.com' || url.hostname === 'www.github.com';
	if (kind === 'repo' && github && !GITHUB_REPO_ROOT.test(s)) {
		return 'Point this at the repo itself (like https://github.com/you/game), not a file or page in it.';
	}
	return null;
}

/**
 * Where the README of a GitHub or GitLab repo lives. HEAD follows whatever the
 * default branch is called, so this doesn't have to guess main vs master.
 */
export function readmeFromRepo(raw: string): string | null {
	const s = raw.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
	if (urlFormatError(s, 'repo')) return null;

	const gh = s.match(/^https?:\/\/(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)$/i);
	if (gh) return `https://github.com/${gh[1]}/${gh[2]}/blob/HEAD/README.md`;

	// group/project or group/subgroup/project, but not a page inside one (/-/…)
	const gl = s.match(/^https?:\/\/(?:www\.)?gitlab\.com\/([^?#]+\/[^/?#]+)$/i);
	if (gl && !gl[1].includes('/-/')) return `https://gitlab.com/${gl[1]}/-/blob/HEAD/README.md`;

	return null;
}
