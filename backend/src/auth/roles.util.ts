import { Role } from './enums/role.enum';

/**
 * True if `roles` grants any of the `want` roles. Superadmin is all-encompassing
 * — it satisfies every check — so callers never special-case it. A tier 2
 * reviewer is also a reviewer.
 */
export const hasRole = (
  roles: string[] | undefined,
  ...want: Role[]
): boolean =>
  !!roles &&
  (roles.includes(Role.Superadmin) ||
    want.some((r) => roles.includes(r)) ||
    (want.includes(Role.Reviewer) && roles.includes(Role.Tier2Reviewer)));

/** True if the user holds any elevated (non-plain-user) role. */
export const isElevated = (roles: string[] | undefined): boolean =>
  hasRole(roles, Role.Admin, Role.Reviewer, Role.EventViewer);
