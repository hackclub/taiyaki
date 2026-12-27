import type { Crew, CrewMe, CrewServer, Invite, Member, PastCrew, Tier } from './crew.ts';

// Made-up crews for trying the crew window and the dashboard tile locally:
// open /app?window=crew&crewdemo (or /app?crewdemo for the tile's spotlight),
// then pick a state from the panel on the right. Nothing here touches the
// server: starting, joining, buying and so on only change the page. Dev builds
// only: whoever uses this checks import.meta.env.DEV first, so a production
// build leaves it all out. (For that, nothing here may call a function while
// loading, since the build can't tell it's safe to drop. So the scenarios are
// functions and plain data.)
export const CREW_DEMO =
	import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('crewdemo');

export const CODE = 'k7mqx3ab';

// the modes as in backend/src/crew/crew-rules.ts, so demo mode needs no server
const EASY: Tier = {
	key: 'easy',
	name: 'Easy',
	targetHours: 73,
	discountHours: 2,
	deadline: '2027-01-15T04:59:59.999Z',
	signupClosesAt: '2027-01-12T04:59:59.999Z',
	signupOpen: true,
};
const MEDIUM: Tier = {
	key: 'medium',
	name: 'Medium',
	targetHours: 72,
	discountHours: 3,
	deadline: '2027-01-11T04:59:59.999Z',
	signupClosesAt: '2027-01-08T04:59:59.999Z',
	signupOpen: true,
};
const HARD: Tier = {
	key: 'hard',
	name: 'Hard',
	targetHours: 70,
	discountHours: 5,
	deadline: '2027-01-06T04:59:59.999Z',
	signupClosesAt: '2027-01-03T04:59:59.999Z',
	signupOpen: true,
};
const TIERS = [EASY, MEDIUM, HARD];

const closed = (t: Tier): Tier => ({ ...t, signupOpen: false });
const hardClosed = () => [EASY, MEDIUM, closed(HARD)];

let nextId = 1;

/** Someone in a crew, with their tracked, shipped and approved hours. */
function person(
	displayName: string,
	[trackedHours, shippedHours, approvedHours]: [number, number, number],
	status: Member['status'],
	extra: Partial<Member> = {},
): Member {
	return {
		memberId: nextId++,
		displayName,
		avatarUrl: null,
		isYou: false,
		joinedAt: '2026-12-20T17:00:00.000Z',
		trackedHours,
		shippedHours,
		approvedHours,
		status,
		codedToday: true,
		daysCodedThisWeek: 6,
		...extra,
	};
}

const you = (hours: [number, number, number], status: Member['status'], extra: Partial<Member> = {}) =>
	person('Ava', hours, status, { isYou: true, ...extra });

/** Joined an hour ago, so you can still leave. */
const justNow = () => ({ joinedAt: new Date(Date.now() - 36e5).toISOString() });

function flame(streak: number, litToday: boolean): Crew['flame'] {
	const days = Array.from({ length: 7 }, (_, i) => ({
		date: new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10),
		lit: i === 6 ? litToday : 6 - i <= streak,
	}));
	return { streak, litToday, days };
}

function crew(name: string, tier: Tier, members: Member[], fire = flame(0, false)): Crew {
	return refresh({
		crewId: 1,
		name,
		tier,
		status: 'active',
		inviteCode: CODE,
		canInvite: true,
		canLeave: true,
		leaveBy: '',
		discountGiven: false,
		members,
		flame: fire,
		groupDm: true,
	});
}

/** Works out the crew's status, and whether it has room and you can leave, like the server. */
function refresh(c: Crew): Crew {
	const size = c.members.length;
	const madeIt = size >= 2 && c.members.every((m) => m.status === 'approved');
	const inReview = size >= 2 && !madeIt && c.members.every((m) => m.status !== 'in_progress');
	const leaveBy = Date.parse(c.members.find((m) => m.isYou)!.joinedAt) + 864e5;
	return {
		...c,
		status: madeIt ? 'made_it' : inReview ? 'in_review' : size < 2 && c.tier.signupOpen ? 'forming' : 'active',
		canInvite: !madeIt && size < 3 && c.tier.signupOpen,
		canLeave: !madeIt && (size < 2 || Date.now() <= leaveBy),
		leaveBy: new Date(leaveBy).toISOString(),
	};
}

const YOU: CrewMe['you'] = {
	trackedHours: 31.4,
	shippedHours: 18,
	approvedHours: 12.5,
	hoursToSpend: 12.5,
	blockedReason: null,
	hasTicket: false,
};

function me(changes: Partial<CrewMe> = {}): CrewMe {
	const mine = changes.crew?.members.find((m) => m.isYou);
	return {
		ticketHours: 75,
		fineHours: 2,
		leaveHours: 24,
		minSize: 2,
		maxSize: 3,
		flameMinutes: 30,
		ticketItemId: 190,
		tiers: TIERS,
		you: { ...YOU, hoursToSpend: mine?.approvedHours ?? YOU.hoursToSpend },
		crew: null,
		pastCrews: [],
		...changes,
	};
}

const blocked = (blockedReason: string, hasTicket = false): Partial<CrewMe> => ({
	you: { ...YOU, blockedReason, hasTicket },
});
const HAS_WON = 'Your last crew made it, so you already have a discount. One each!';
const STILL_IN_REVIEW = "Your last crew's hours are still in review, so you can't be in another one yet.";
const NO_HACKATIME = 'Link Hackatime first, so your crew can see your hours.';
const HAVE_TICKET = "You already have your Taiyaki Ticket, so you don't need a crew. See you in Osaka!";

const past = (status: PastCrew['status'], changes: Partial<PastCrew> = {}): PastCrew[] => [
	{
		crewId: 9,
		name: 'Golden Guppies',
		tier: closed(HARD),
		status,
		discountGiven: false,
		fined: status === 'missed',
		fineTaken: false,
		...changes,
	},
];

/** A crew that made Hard mode: 70 hours each. */
const winners = (changes: Partial<Crew> = {}): Crew => ({
	...crew(
		'Golden Guppies',
		closed(HARD),
		[you([75, 73, 71.5], 'approved'), person('Leo', [88, 84, 81], 'approved'), person('Mei', [74, 70, 70], 'approved')],
		flame(15, true),
	),
	...changes,
});

const friends = (...names: string[]) => names.map((displayName) => ({ displayName, avatarUrl: null }));
const invite = (changes: Partial<Invite> = {}): Invite => ({
	name: 'Toasty Tuna',
	tier: HARD,
	status: 'active',
	members: friends('Hana', 'Leo'),
	full: false,
	...changes,
});

/**
 * invite: the crew an invite link shows, or null for a link that's no good.
 * refuse: what the server says when you try to join it.
 */
export type Scenario = {
	id: string;
	group: string;
	label: string;
	me: () => CrewMe;
	invite?: () => Invite | null;
	refuse?: string;
};

export const SCENARIOS: Scenario[] = [
	{ id: 'new', group: 'opening page', label: 'no crew yet', me },
	{ id: 'hard-closed', group: 'opening page', label: 'hard mode closed', me: () => me({ tiers: hardClosed() }) },
	{ id: 'all-closed', group: 'opening page', label: 'every mode closed', me: () => me({ tiers: TIERS.map(closed) }) },
	{
		id: 'no-hackatime',
		group: 'opening page',
		label: 'hackatime not linked',
		me: () => me(blocked(NO_HACKATIME)),
	},
	{ id: 'has-ticket', group: 'opening page', label: 'already has a ticket', me: () => me(blocked(HAVE_TICKET, true)) },

	{ id: 'invite', group: 'invite link', label: 'invited to a crew', me, invite: () => invite() },
	{
		id: 'invite-full',
		group: 'invite link',
		label: 'crew is full',
		me,
		invite: () => invite({ full: true, members: friends('Hana', 'Leo', 'Mei') }),
	},
	{ id: 'invite-made-it', group: 'invite link', label: 'crew already made it', me, invite: () => invite({ status: 'made_it' }) },
	{ id: 'invite-closed', group: 'invite link', label: 'signup closed', me, invite: () => invite({ tier: closed(HARD) }) },
	{ id: 'invite-empty', group: 'invite link', label: 'everyone left it', me, invite: () => invite({ members: [] }) },
	{
		id: 'invite-refused',
		group: 'invite link',
		label: 'fills up as you join',
		me,
		invite: () => invite(),
		refuse: 'That crew is full.',
	},
	{
		id: 'invite-no-hackatime',
		group: 'invite link',
		label: 'invited, hackatime not linked',
		me: () => me(blocked(NO_HACKATIME)),
		invite: () => invite(),
	},
	{ id: 'invite-bad', group: 'invite link', label: "code doesn't work", me, invite: () => null },

	{
		id: 'alone',
		group: 'in a crew',
		label: 'just you so far',
		me: () => me({ crew: crew('Crispy Koi', MEDIUM, [you([31.4, 18, 12.5], 'in_progress', justNow())]) }),
	},
	{
		id: 'alone-late',
		group: 'in a crew',
		label: 'just you, for over a day',
		me: () => me({ crew: crew('Crispy Koi', MEDIUM, [you([31.4, 18, 12.5], 'in_progress')]) }),
	},
	{
		id: 'just-joined',
		group: 'in a crew',
		label: 'just joined, can still leave',
		me: () =>
			me({
				crew: crew(
					'Crispy Koi',
					HARD,
					[you([61.4, 48, 42.5], 'in_progress', justNow()), person('Hana', [58.2, 40, 40], 'in_progress')],
					flame(1, true),
				),
			}),
	},
	{
		id: 'just-joined-closed',
		group: 'in a crew',
		label: 'just joined, signup closed since',
		me: () =>
			me({
				crew: crew(
					'Crispy Koi',
					closed(HARD),
					[you([61.4, 48, 42.5], 'in_progress', justNow()), person('Hana', [58.2, 40, 40], 'in_progress')],
					flame(1, true),
				),
			}),
	},
	{
		id: 'duo',
		group: 'in a crew',
		label: 'two, still coding',
		me: () =>
			me({
				crew: crew(
					'Crispy Koi',
					HARD,
					[you([61.4, 48, 42.5], 'in_progress'), person('Hana', [58.2, 40, 40], 'in_progress', { codedToday: false })],
					flame(4, false),
				),
			}),
	},
	{
		id: 'trio',
		group: 'in a crew',
		label: 'three, long names',
		me: () =>
			me({
				crew: crew('Midnight Mackerel Appreciation Club', EASY, [
					you([31.4, 18, 12.5], 'in_progress'),
					person('Hana', [78.2, 76, 40], 'awaiting_review'),
					person('Bartholomew Featherstone', [12, 0, 0], 'in_progress', { codedToday: false, daysCodedThisWeek: 0 }),
				]),
			}),
	},
	{
		id: 'time-zones',
		group: 'in a crew',
		label: 'all coded, on different dates',
		me: () =>
			me({
				crew: crew(
					'Crispy Koi',
					MEDIUM,
					[you([61.4, 48, 42.5], 'in_progress'), person('Hana', [58.2, 40, 40], 'in_progress')],
					flame(4, false),
				),
			}),
	},
	{
		id: 'waiting',
		group: 'in a crew',
		label: 'waiting on a crewmate',
		me: () =>
			me({
				crew: crew(
					'Golden Guppies',
					closed(HARD),
					[you([75, 73, 51.5], 'awaiting_review'), person('Leo', [68, 62, 51], 'in_progress')],
					flame(9, true),
				),
			}),
	},
	{
		id: 'in-review',
		group: 'in a crew',
		label: 'all shipped, in review',
		me: () =>
			me({
				crew: crew(
					'Golden Guppies',
					closed(HARD),
					[you([75, 73, 71.5], 'approved'), person('Leo', [79, 76, 51], 'awaiting_review')],
					flame(9, true),
				),
			}),
	},
	{
		id: 'shrunk',
		group: 'in a crew',
		label: 'crewmate left, signup closed',
		me: () => me({ crew: crew('Crispy Koi', closed(HARD), [you([61.4, 48, 42.5], 'in_progress')]) }),
	},
	{
		id: 'shrunk-ready',
		group: 'in a crew',
		label: 'left alone, has the hours',
		me: () =>
			me({ tiers: hardClosed(), crew: crew('Crispy Koi', closed(HARD), [you([82, 79, 76.5], 'approved')]) }),
	},
	{
		id: 'shrunk-ticket',
		group: 'in a crew',
		label: 'left alone, has a ticket',
		me: () =>
			me({
				...blocked(HAVE_TICKET, true),
				tiers: hardClosed(),
				crew: crew('Crispy Koi', closed(HARD), [you([82, 79, 76.5], 'approved')]),
			}),
	},
	{
		id: 'shrunk-closed',
		group: 'in a crew',
		label: 'left alone, every mode closed',
		me: () =>
			me({
				tiers: TIERS.map(closed),
				crew: crew('Crispy Koi', closed(EASY), [you([61.4, 48, 42.5], 'in_progress')]),
			}),
	},
	{ id: 'made-it', group: 'your crew made it', label: 'discount to come', me: () => me({ crew: winners() }) },
	{
		id: 'can-buy',
		group: 'your crew made it',
		label: 'you can buy your ticket',
		me: () => me({ you: { ...YOU, hoursToSpend: 76.5 }, crew: winners({ discountGiven: true }) }),
	},
	{
		id: 'spent',
		group: 'your crew made it',
		label: 'discount given, but spent some',
		me: () => me({ you: { ...YOU, hoursToSpend: 68.5 }, crew: winners({ discountGiven: true }) }),
	},
	{
		id: 'going',
		group: 'your crew made it',
		label: 'you have your ticket',
		me: () => me({ ...blocked(HAVE_TICKET, true), crew: winners({ discountGiven: true }) }),
	},

	{
		id: 'past-in-review',
		group: 'after the date',
		label: 'all shipped, in review',
		me: () => me({ ...blocked(STILL_IN_REVIEW), tiers: hardClosed(), pastCrews: past('in_review') }),
	},
	{
		id: 'past-made',
		group: 'after the date',
		label: 'made it, discount to come',
		me: () => me({ ...blocked(HAS_WON), tiers: hardClosed(), pastCrews: past('made_it') }),
	},
	{
		id: 'past-given',
		group: 'after the date',
		label: 'made it, can buy a ticket',
		me: () =>
			me({
				you: { ...YOU, blockedReason: HAS_WON, hoursToSpend: 76.5 },
				tiers: hardClosed(),
				pastCrews: past('made_it', { discountGiven: true }),
			}),
	},
	{
		id: 'past-going',
		group: 'after the date',
		label: 'made it, has a ticket',
		me: () => me({ ...blocked(HAVE_TICKET, true), tiers: hardClosed(), pastCrews: past('made_it', { discountGiven: true }) }),
	},
	{
		id: 'past-missed',
		group: 'after the date',
		label: "didn't make it, fine to come",
		me: () => me({ tiers: hardClosed(), pastCrews: past('missed') }),
	},
	{
		id: 'past-fined',
		group: 'after the date',
		label: "didn't make it, fine taken",
		me: () => me({ tiers: hardClosed(), pastCrews: past('missed', { fineTaken: true }) }),
	},
	{
		id: 'past-alone',
		group: 'after the date',
		label: 'left alone, no fine',
		me: () => me({ tiers: hardClosed(), pastCrews: past('missed', { fined: false }) }),
	},
	{
		id: 'past-unformed',
		group: 'after the date',
		label: 'nobody joined in time',
		me: () => me({ tiers: hardClosed(), pastCrews: past('unformed') }),
	},
];

// The picked state, as the buttons have since changed it. Lives as long as
// the page, and is the tile's too.
let picked: Scenario | null = null;
let shown: CrewMe | null = null;

export function demoMe(): CrewMe {
	const now = shown ?? me();
	return (shown = { ...now, crew: now.crew && refresh(now.crew) });
}

export function pickDemo(id: string): Scenario {
	picked = SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
	shown = picked.me();
	return picked;
}

// a code typed on the opening page finds a crew too
const invited = () => (picked?.invite ? picked.invite() : invite());

const answer = async (data: CrewMe) => ({ data: (shown = data) });

function changeCrew(change: (c: Crew) => Partial<Crew>) {
	const current = demoMe();
	return answer({ ...current, crew: current.crew && refresh({ ...current.crew, ...change(current.crew) }) });
}

export const demoServer: CrewServer = {
	invite: async (code) => {
		const data = code === CODE && invited();
		if (data) return { data };
		return { error: { error: 'No crew has that code. Check the link?' }, response: { status: 404 } };
	},
	start: (key) => {
		const tier = demoMe().tiers.find((t) => t.key === key) ?? MEDIUM;
		return answer({ ...demoMe(), crew: crew('Fluffy Pufferfish', tier, [you([31.4, 18, 12.5], 'in_progress', justNow())]) });
	},
	join: async () => {
		if (picked?.refuse) return { error: { error: picked.refuse }, response: { status: 403 } };
		const { name, tier, members } = invited() ?? invite();
		const mates = members.map((m) => person(m.displayName ?? 'Hana', [58.2, 40, 40], 'in_progress'));
		return answer({
			...demoMe(),
			crew: crew(
				name,
				tier,
				[you([31.4, 18, 12.5], 'in_progress', { codedToday: false, ...justNow() }), ...mates],
				flame(4, false),
			),
		});
	},
	leave: () => answer({ ...demoMe(), crew: null }),
	rename: (name) => changeCrew(() => ({ name })),
};

/** "link hackatime": there's no other tab, so it's just linked now. */
export const demoLink = () => answer({ ...demoMe(), you: { ...demoMe().you, blockedReason: null } });

/** "buy your ticket": there's no shop to open, so you just have one now. */
export const demoBuy = () => answer({ ...demoMe(), ...blocked(HAVE_TICKET, true) });
