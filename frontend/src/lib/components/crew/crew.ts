import { api, type components } from '#lib/api/index.ts';
import type { CrewMe } from '#lib/store/crewCache.ts';

export type { CrewMe };
export type Tier = components['schemas']['CrewTierResponse'];
export type TierKey = Tier['key'];
export type Crew = components['schemas']['CrewResponse'];
export type Member = components['schemas']['CrewMemberResponse'];
export type PastCrew = components['schemas']['PastCrewResponse'];
export type Invite = components['schemas']['CrewInviteResponse'];

/** `response` is missing when the server couldn't be reached. */
export type Result<T> = Promise<{ data?: T; error?: unknown; response?: { status: number } }>;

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

// Starting and joining sit right beside the lines saying what your crew sees
// and what missing costs, so pressing the button is the agreement (agreeToShare).
export const crewServer: CrewServer = {
	invite: (code) => api.GET('/api/crew/invite/{code}', { params: { path: { code } } }),
	start: (tier) => api.POST('/api/crew', { body: { tier, agreeToShare: true } }),
	join: (code) => api.POST('/api/crew/join', { body: { code, agreeToShare: true } }),
	leave: () => api.POST('/api/crew/leave'),
	remove: (memberId) => api.POST('/api/crew/members/{memberId}/remove', { params: { path: { memberId } } }),
	rename: (name) => api.PATCH('/api/crew/name', { body: { name } }),
};

/** Whether the server said no, rather than broke: asking again won't change its mind. */
export const saidNo = (response?: { status: number }) =>
	!!response && response.status >= 400 && response.status < 500 && response.status !== 429;

/**
 * "Dec 31", kept on one line. Crew dates are the end of a day in New York, so
 * they're shown as that day wherever you are.
 */
export function day(iso: string) {
	const date = new Date(iso);
	return date
		.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })
		.replace(' ', '\u00a0');
}

/** "Sunday 5:32 PM" where you are, with the time kept on one line */
export const moment = (iso: string) =>
	new Date(iso)
		.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' })
		.replace(/\s(?=[AP]M)/, '\u00a0');

/** Hours to one decimal: "42.5", "40" */
export const hours = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** "a", "a and b", "a, b and c" */
export function list(xs: string[]) {
	if (xs.length <= 1) return xs[0] ?? '';
	return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

export const nameOf = (m: { displayName: string | null }) => m.displayName ?? 'someone';

export const anyModeOpen = (me: CrewMe) => me.tiers.some((t) => t.signupOpen);

/** Hackatime is the one thing in the way that has a button to fix it. The API only says so in words. */
export const needsHackatime = (me: CrewMe) => !!me.you.blockedReason?.includes('Hackatime');

/** Alone in a crew nobody can join any more, so it can't get the discount. */
export const isStuck = (me: CrewMe, crew: Crew) => crew.members.length < me.minSize && !crew.canInvite;

/** Whether being removed now still means the fine: signup has closed, so nobody can take the place. */
export const removalCosts = (crew: Crew) => !crew.tier.signupOpen;

/**
 * Whether you can buy the ticket right now. That's your shop balance, not your
 * approved hours: hours spent on other things can't buy it.
 */
export const canBuy = (me: CrewMe, crew: Crew) =>
	me.you.hoursToSpend >= me.targetHours && crew.members.some((m) => m.isYou && m.status !== 'has_ticket');

/** The invite code in whatever was typed or pasted: the code, or a whole invite link. */
export function codeFrom(text: string) {
	return (/[?&]code=([\w-]+)/.exec(text)?.[1] ?? text).trim();
}

/** What a reader would call the letters: a flag or a thumbs-up with a skin tone is one. */
export function letters(text: string) {
	if (!('Segmenter' in Intl)) return [...text];
	return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
}
