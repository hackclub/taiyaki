import { api, type components } from '#lib/api/index.ts';
import type { CrewMe } from '#lib/store/crewCache.ts';

export type { CrewMe };
export type Tier = components['schemas']['CrewTierResponse'];
export type TierKey = Tier['key'];
export type Crew = components['schemas']['CrewResponse'];
export type Member = components['schemas']['CrewMemberResponse'];
export type PastCrew = components['schemas']['PastCrewResponse'];
export type Invite = components['schemas']['CrewInviteResponse'];

type Result<T> = Promise<{ data?: T; error?: unknown }>;

// Everything the crew window asks the server. ?crewdemo swaps in a made-up
// one (crew-demo.ts). Every action answers with your whole crew state.
export type CrewServer = {
	invite(code: string): Result<Invite>;
	start(tier: TierKey): Result<CrewMe>;
	join(code: string): Result<CrewMe>;
	leave(): Result<CrewMe>;
	remove(memberId: number): Result<CrewMe>;
	rename(name: string): Result<CrewMe>;
};

// Starting and joining sit right beside the line saying what your crew sees,
// so pressing the button is the agreement (agreeToShare).
export const crewServer: CrewServer = {
	invite: (code) => api.GET('/api/crew/invite/{code}', { params: { path: { code } } }),
	start: (tier) => api.POST('/api/crew', { body: { tier, agreeToShare: true } }),
	join: (code) => api.POST('/api/crew/join', { body: { code, agreeToShare: true } }),
	leave: () => api.POST('/api/crew/leave'),
	remove: (memberId) => api.POST('/api/crew/members/{memberId}/remove', { params: { path: { memberId } } }),
	rename: (name) => api.PATCH('/api/crew/name', { body: { name } }),
};

/** "Dec 31". Crew dates are the end of a day in New York, so they're shown as that day wherever you are. */
export function day(iso: string) {
	return new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' });
}

/** Hours to one decimal: "42.5", "40" */
export const hours = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** "a", "a and b", "a, b and c" */
export function list(xs: string[]) {
	if (xs.length <= 1) return xs[0] ?? '';
	return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

export const nameOf = (m: { displayName: string | null }) => m.displayName ?? 'someone';
