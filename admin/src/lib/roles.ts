/**
 * True if `roles` grants any of the `want` roles. Superadmin is all-encompassing
 * — it satisfies every check — so callers never special-case it. A tier 2
 * reviewer is also a reviewer. Mirrors the backend `hasRole` helper.
 */
export function hasRole(roles: string[] | undefined, ...want: string[]): boolean {
	if (!roles) return false;
	return (
		roles.includes('superadmin') ||
		want.some((r) => roles.includes(r)) ||
		(want.includes('reviewer') && roles.includes('tier2_reviewer'))
	);
}

/** The roles that may sign into the admin dashboard at all. */
export const PRIVILEGED_ROLES = [
	'admin',
	'reviewer',
	'tier2_reviewer',
	'event_viewer',
	'faq_editor',
	'superadmin'
];

/** True if the user may access the admin dashboard (holds any elevated role). */
export function isPrivileged(roles: string[] | undefined): boolean {
	return hasRole(roles, 'admin', 'reviewer', 'event_viewer', 'faq_editor');
}

/** True if the user can do tier 2, the last check before a ship pays out. */
export function canTier2(roles: string[] | undefined): boolean {
	return hasRole(roles, 'tier2_reviewer', 'admin');
}

/** Admin pages a collaborator with no other dashboard role may open. */
export const FAQ_EDITOR_PAGES = ['/faq', '/guides'];

/**
 * An FAQ collaborator with no other dashboard role: they get the FAQ and guides
 * pages, so the sidebar shows just those and every other page sends them to FAQ.
 */
export function isFaqEditorOnly(roles: string[] | undefined): boolean {
	return !!roles?.includes('faq_editor') && !hasRole(roles, 'admin', 'reviewer', 'event_viewer');
}
