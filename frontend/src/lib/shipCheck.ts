import { api, type components } from '#lib/api/index.ts';

export type ShipIssue = components['schemas']['ShipIssue'];
export type ShipCheck = components['schemas']['ShipCheckResponse'];

// Fixed on Hack Club Auth, then a re-auth (or, for ID, just checking again).
const ACCOUNT_CODES: ShipIssue['code'][] = ['profile', 'address', 'idv'];
// The check couldn't run. Not a verdict, so it never blocks; submit checks again.
const UNAVAILABLE_CODES: ShipIssue['code'][] = ['idv_unavailable', 'hackatime_unavailable'];
// Filled in on the details step, so it only matters once you're past it.
const DETAILS_CODES: ShipIssue['code'][] = ['incomplete'];

export interface SortedShipCheck {
	// can't ship right now, nothing in the ship flow fixes it
	blockers: ShipIssue[];
	// fixed on Hack Club Auth
	account: ShipIssue[];
	// project fields still missing
	details: ShipIssue[];
	// a check that couldn't run
	unavailable: ShipIssue[];
	trackedHours: number | null;
	requiredHours: number | null;
}

export function sortShipCheck(check: ShipCheck): SortedShipCheck {
	const pick = (codes: ShipIssue['code'][]) => check.issues.filter((i) => codes.includes(i.code));
	const known = [...ACCOUNT_CODES, ...UNAVAILABLE_CODES, ...DETAILS_CODES];
	return {
		blockers: check.issues.filter((i) => !known.includes(i.code)),
		account: pick(ACCOUNT_CODES),
		details: pick(DETAILS_CODES),
		unavailable: pick(UNAVAILABLE_CODES),
		trackedHours: check.trackedHours ?? null,
		requiredHours: check.requiredHours ?? null,
	};
}

/** Same gates as submit, asked up front. Null if the check itself failed. */
export async function fetchShipCheck(projectId: string | number): Promise<SortedShipCheck | null> {
	try {
		const { data } = await api.GET('/api/projects/auth/{id}/ship-check', {
			params: { path: { id: Number(projectId) } },
		});
		return data ? sortShipCheck(data) : null;
	} catch {
		return null;
	}
}
