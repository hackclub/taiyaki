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
	rename(name: string): Result<CrewMe>;
};

// Starting and joining sit right beside the lines saying what your crew sees
// and what missing costs, so pressing the button is the agreement (agreeToShare).
export const crewServer: CrewServer = {
	invite: (code) => api.GET('/api/crew/invite/{code}', { params: { path: { code } } }),
	start: (tier) => api.POST('/api/crew', { body: { tier, agreeToShare: true } }),
	join: (code) => api.POST('/api/crew/join', { body: { code, agreeToShare: true } }),
	leave: () => api.POST('/api/crew/leave'),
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

/** Whether a crew of yours made it, the one you're in or one before it. */
export const hasWon = (me: CrewMe) =>
	me.crew?.status === 'made_it' || me.pastCrews.some((p) => p.status === 'made_it');

/** What a crew sees once everyone has shipped, until the last approval. An organizer's exact words. */
export const IN_REVIEW = "yay! your hours are in-review, after they're approved - you'll get the discount :)";

/** Whether a crew of yours is waiting on reviews, the one you're in or one before it. */
export const inReview = (me: CrewMe) =>
	me.crew?.status === 'in_review' || me.pastCrews.some((p) => p.status === 'in_review');

/**
 * Whether to send you to the shop for your ticket: your crew made it, and your
 * shop balance covers it. That's not the same as your approved hours, which
 * don't have your discount in them, or what you've spent on other things.
 */
export const canBuy = (me: CrewMe) => hasWon(me) && !me.you.hasTicket && me.you.hoursToSpend >= me.ticketHours;

/** "5 more hours": what's missing from your shop balance for the ticket */
export function moreHours(me: CrewMe) {
	const short = hours(me.ticketHours - me.you.hoursToSpend);
	return `${short} more ${short === '1' ? 'hour' : 'hours'}`;
}

/** The invite code in whatever was typed or pasted: the code, or a whole invite link. */
export function codeFrom(text: string) {
	return (/[?&]code=([\w-]+)/.exec(text)?.[1] ?? text).trim();
}

/** What a reader would call the letters: a flag or a thumbs-up with a skin tone is one. */
export function letters(text: string) {
	if (!('Segmenter' in Intl)) return [...text];
	return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
}
