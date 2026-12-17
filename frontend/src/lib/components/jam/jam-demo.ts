import { writable } from 'svelte/store';
import type { components } from '#lib/api/index.ts';

type Entry = components['schemas']['JamGalleryEntry'];
type Status = components['schemas']['JamStatus'];
type Stars = components['schemas']['JamStars'];

// Made-up jam for trying the jam window locally: open it with ?jamdemo in
// the address (dev builds only, see JamWindow.svelte), then pick a moment of
// the jam from the panel on the right (JamDemoPanel.svelte). Nothing here
// touches the server: entering, joining, voting and so on only change the
// page, and switching scenario starts it fresh.

const GAMES: [string, string, ...string[]][] = [
	['Mochi Dash', 'Run through a night market catching mochi before the stalls close.', 'Hana', 'Leo'],
	['Train to Kyoto', 'Keep the shinkansen on time by switching tracks faster and faster.', 'Leo'],
	['Koi Pond', 'A calm little game about feeding koi and not scaring them away.', 'Mei'],
	['Onigiri Stack', 'Stack rice balls as high as you can without the tower falling over.', 'Ren'],
	['Lost in Shibuya', 'Find your friends in the busiest crossing in the world.', 'Sam'],
	['Taiyaki Factory', 'Fill, flip and box taiyaki for a queue that never ends.', 'Ava'],
	['Fuji Climb', 'A tiny platformer up the mountain before sunrise.', 'Kai'],
	['Vending Machine Quest', 'Every vending machine in Tokyo has a secret. Find them all.', 'Noor'],
	['Paper Crane', 'Fold paper cranes in the right order to make a wish.', 'Ivy'],
	['Ramen Rhythm', 'Slurp to the beat. Miss a note and the broth goes cold.', 'Ben'],
];

// You are Ava, and your game is Taiyaki Factory. Mochi Dash is a team of two
// (Hana and Leo) that you can ask to join with your own copy of it.
const YOU = 'Ava';
const MINE = -6;
const MOCHI = -1;
const MOCHI_COPY = -100;

const PROJECTS = {
	factory: { projectId: MINE, title: 'Taiyaki Factory' },
	mochiCopy: { projectId: MOCHI_COPY, title: 'Mochi Dash (my copy)', copyOf: MOCHI },
};

type DemoProject = { projectId: number; title: string; shipped: boolean; copyOf?: number };
type Teammate = { memberId: number; name: string; accepted: boolean };

// One moment of the jam, from your side.
export type World = {
	phase: 'before' | 'submissions' | 'voting' | 'closed';
	projects: DemoProject[];
	/** your own project that's entered, if any */
	entered: number | null;
	/** other people on your entry, or asking to join it */
	teammates: Teammate[];
	/** your request to join Mochi Dash's team */
	joining: { memberId: number; projectId: number; accepted: boolean } | null;
	/** entries you've rated */
	voted: number[];
};

const factory = (shipped = true): DemoProject => ({ ...PROJECTS.factory, shipped });
const mochiCopy = (): DemoProject => ({ ...PROJECTS.mochiCopy, shipped: true });

const base: World = { phase: 'submissions', projects: [], entered: null, teammates: [], joining: null, voted: [] };
const allButMine = () => GAMES.map((_, i) => -(i + 1)).filter((id) => id !== MINE);

export type Scenario = { id: string; group: string; label: string; world: () => World };

export const SCENARIOS: Scenario[] = [
	{ id: 'before', group: 'before the jam', label: 'before kickoff', world: () => ({ ...base, phase: 'before' }) },

	{ id: 'sub-none', group: 'during the jam', label: 'no project yet', world: () => ({ ...base }) },
	{
		id: 'sub-unshipped',
		group: 'during the jam',
		label: 'made a project, not shipped',
		world: () => ({ ...base, projects: [factory(false)] }),
	},
	{
		id: 'sub-ready',
		group: 'during the jam',
		label: 'shipped, not submitted',
		world: () => ({ ...base, projects: [factory(), mochiCopy()] }),
	},
	{
		id: 'sub-entered',
		group: 'during the jam',
		label: 'submitted (can still edit)',
		world: () => ({ ...base, projects: [factory()], entered: MINE }),
	},
	{
		id: 'sub-team',
		group: 'during the jam',
		label: 'team, someone asking to join',
		world: () => ({
			...base,
			projects: [factory()],
			entered: MINE,
			// two asking: accepting either fills the team and declines the other
			teammates: [
				{ memberId: 101, name: 'Kai', accepted: true },
				{ memberId: 102, name: 'Noor', accepted: false },
				{ memberId: 104, name: 'Ben', accepted: false },
			],
		}),
	},
	{
		id: 'sub-full',
		group: 'during the jam',
		label: 'team is full',
		world: () => ({
			...base,
			projects: [factory()],
			entered: MINE,
			teammates: [
				{ memberId: 101, name: 'Kai', accepted: true },
				{ memberId: 103, name: 'Ivy', accepted: true },
			],
		}),
	},
	{
		id: 'sub-waiting',
		group: 'during the jam',
		label: 'asked to join a team',
		world: () => ({
			...base,
			projects: [mochiCopy()],
			joining: { memberId: 201, projectId: MOCHI_COPY, accepted: false },
		}),
	},
	{
		id: 'sub-joined',
		group: 'during the jam',
		label: 'joined a team',
		world: () => ({
			...base,
			projects: [mochiCopy()],
			joining: { memberId: 201, projectId: MOCHI_COPY, accepted: true },
		}),
	},

	{
		id: 'vote-none',
		group: 'voting',
		label: "submitted, hasn't voted",
		world: () => ({ ...base, phase: 'voting', projects: [factory()], entered: MINE }),
	},
	{
		id: 'vote-some',
		group: 'voting',
		label: 'voted on a few',
		world: () => ({ ...base, phase: 'voting', projects: [factory()], entered: MINE, voted: [-2, -3, -4] }),
	},
	{
		id: 'vote-all',
		group: 'voting',
		label: 'voted on every game',
		world: () => ({ ...base, phase: 'voting', projects: [factory()], entered: MINE, voted: allButMine() }),
	},
	{
		id: 'vote-out',
		group: 'voting',
		label: "didn't submit a game",
		world: () => ({ ...base, phase: 'voting' }),
	},

	{
		id: 'closed-voted',
		group: 'after voting',
		label: 'submitted and voted',
		world: () => ({ ...base, phase: 'closed', projects: [factory()], entered: MINE, voted: [-2, -3, -4, -8] }),
	},
	{
		id: 'closed-out',
		group: 'after voting',
		label: "didn't submit a game",
		world: () => ({ ...base, phase: 'closed' }),
	},
];

// The picked moment, shared by the jam window and the dashboard's join-request
// notes (JamTeamNotes.svelte), so a request accepted in one shows in the
// other. Lives as long as the page; null until the jam window first opens.
export const demoState = writable<{ id: string; world: World } | null>(null);
// the jam's real dates (backend/src/jam/jam-dates.ts), so demo mode needs no server
export const DEMO_DATES: Status['dates'] = {
	jamStart: '2026-12-13T17:00:00.000Z',
	submissionsClose: '2026-12-18T22:00:00.000Z',
	votingEnd: '2026-12-20T14:00:00.000Z',
	closingCeremonies: '2026-12-20T17:00:00.000Z',
};

const sampleStars = (id: number): Stars => ({ fun: 3 + (-id % 3), art: 2 + (-id % 4), theme: 5 - (-id % 3) });

/** The status and gallery the jam window shows for a world. */
export function build(world: World, dates: Status['dates']): { status: Status; entries: Entry[] } {
	const onMochi = world.joining?.accepted ?? false;
	const acceptedMates = world.teammates.filter((m) => m.accepted);

	const projects: Status['projects'] = world.projects.map((p) => {
		const joining = world.joining?.projectId === p.projectId ? world.joining : null;
		return {
			projectId: p.projectId,
			projectTitle: p.title,
			screenshotUrl: null,
			shipped: p.shipped,
			entryId: world.entered === p.projectId ? MINE : joining?.accepted ? MOCHI : null,
			membership: joining
				? { memberId: joining.memberId, entryId: MOCHI, accepted: joining.accepted, teamGameTitle: 'Mochi Dash' }
				: null,
		};
	});

	let team: Status['team'] = null;
	if (world.entered !== null) {
		team = {
			entryId: MINE,
			projectTitle: PROJECTS.factory.title,
			maxSize: 3,
			full: acceptedMates.length + 1 >= 3,
			members: [
				{ memberId: null, displayName: YOU, avatarUrl: null, projectTitle: PROJECTS.factory.title, accepted: true, you: true },
				...world.teammates.map((m) => ({
					memberId: m.memberId,
					displayName: m.name,
					avatarUrl: null,
					projectTitle: `${PROJECTS.factory.title} (${m.name}'s copy)`,
					accepted: m.accepted,
					you: false,
				})),
			],
		};
	} else if (onMochi) {
		team = {
			entryId: MOCHI,
			projectTitle: 'Mochi Dash',
			maxSize: 3,
			full: true,
			members: [
				{ memberId: null, displayName: 'Hana', avatarUrl: null, projectTitle: 'Mochi Dash', accepted: true, you: false },
				{ memberId: 301, displayName: 'Leo', avatarUrl: null, projectTitle: 'Mochi Dash', accepted: true, you: false },
				{ memberId: 201, displayName: YOU, avatarUrl: null, projectTitle: PROJECTS.mochiCopy.title, accepted: true, you: true },
			],
		};
	}

	const participant = world.entered !== null || onMochi;

	const entries: Entry[] = [];
	GAMES.forEach(([title, description, ...makers], i) => {
		const entryId = -(i + 1);
		if (entryId === MINE && world.entered === null) return; // you haven't submitted it
		let authors = makers;
		if (entryId === MINE) authors = [YOU, ...acceptedMates.map((m) => m.name)];
		if (entryId === MOCHI && onMochi) authors = [...makers, YOU];
		entries.push({
			entryId,
			project: {
				projectId: entryId,
				projectTitle: title,
				projectType: 'game',
				description,
				screenshotUrl: null,
				playableUrl: 'https://example.com',
				repoUrl: i % 3 === 2 ? null : 'https://github.com',
			},
			authors: authors.map((displayName) => ({ displayName, avatarUrl: null })),
			mine: entryId === MINE ? world.entered !== null : entryId === MOCHI && onMochi,
			myVote: world.voted.includes(entryId) ? sampleStars(entryId) : null,
		});
	});

	return {
		status: {
			phase: world.phase,
			dates,
			projects,
			team,
			participant,
			canVote: participant && world.phase === 'voting',
		},
		entries: world.phase === 'before' ? [] : entries,
	};
}

// What the "your entry" tab's buttons do in demo mode.
export type DemoAction =
	| { type: 'enter'; projectId: number }
	| { type: 'withdraw' }
	| { type: 'join'; projectId: number }
	| { type: 'accept'; memberId: number }
	| { type: 'remove'; memberId: number };

export type DemoTeamMatch = { entryId: number; projectTitle: string; makers: string[]; full: boolean; yours: boolean };

/** Applies a button press to the world; entering a copy of Mochi Dash answers with the team it matches. */
export function act(world: World, action: DemoAction): DemoTeamMatch | null {
	switch (action.type) {
		case 'enter': {
			// one game per person, like the server
			if (world.entered !== null || world.joining) return null;
			const p = world.projects.find((x) => x.projectId === action.projectId);
			if (p?.copyOf === MOCHI) {
				return { entryId: MOCHI, projectTitle: 'Mochi Dash', makers: ['Hana', 'Leo'], full: false, yours: false };
			}
			world.entered = action.projectId;
			return null;
		}
		case 'withdraw':
			world.entered = null;
			world.teammates = [];
			return null;
		case 'join':
			if (world.entered !== null || world.joining) return null;
			world.joining = { memberId: 201, projectId: action.projectId, accepted: false };
			return null;
		case 'accept': {
			const m = world.teammates.find((x) => x.memberId === action.memberId);
			if (m) m.accepted = true;
			// a team that's now full declines everyone else still asking
			if (world.teammates.filter((x) => x.accepted).length + 1 >= 3) {
				world.teammates = world.teammates.filter((x) => x.accepted);
			}
			return null;
		}
		case 'remove':
			if (world.joining?.memberId === action.memberId) world.joining = null;
			else world.teammates = world.teammates.filter((x) => x.memberId !== action.memberId);
			return null;
	}
}
