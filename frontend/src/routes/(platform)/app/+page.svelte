<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '$lib/api';
	import { userStore } from '$lib/store/userCache';
	import { projectsStore, fetchProjects } from '$lib/store/projectCache';
	import { pollWhileVisible } from '$lib/perf';
	import { hasRole } from '$lib/roles';
	import type { PageData } from './$types';

	type CommunityEvent = components['schemas']['CommunityEventResponse'];
	type LeaderboardEntry = components['schemas']['StreakLeaderboardEntry'];

	let { data }: { data: PageData } = $props();

	const HUDDLE_CHANNEL = 'C0AGKQ6K476';
	const HUDDLE_HREF = `https://hackclub.enterprise.slack.com/archives/${HUDDLE_CHANNEL}`;

	let loaded = $state(false);
	let completedHours = $state(0);
	let approvedHours = $state(0);
	let leaderboard = $state<LeaderboardEntry[] | null>(null);
	let todayMinutesLeft = $state<number | null>(null);
	let activeCodersToday = $state<number | null>(null);
	let huddleActive = $state(false);
	let huddleMembers = $state(0);

	const now = new Date();
	// Projects with no Hackatime project linked track no time, so they can never
	// ship. Permanently rejected projects can't be linked, so skip them.
	const unlinkedProjects = $derived(
		$projectsStore.projects.filter(
			(p) => !p.permReject && (p.nowHackatimeProjects?.length ?? 0) === 0,
		),
	);
	const isAdmin = $derived(hasRole($userStore.roles, 'admin', 'reviewer', 'event_viewer'));
	const upcomingEvents = $derived(
		(data.communityEvents ?? [])
			.filter((e) => new Date(e.end) >= now)
			.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
	);

	function isLive(event: CommunityEvent) {
		return new Date(event.start) <= now && new Date(event.end) >= now;
	}

	function formatEventTime(event: CommunityEvent) {
		const start = new Date(event.start);
		const end = new Date(event.end);
		const day = start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
		const from = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
		const to = end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
		return `${day}, ${from} – ${to}`;
	}

	async function fetchHours() {
		const [totalRes, approvedRes] = await Promise.all([
			api.GET('/api/hackatime/hours/total'),
			api.GET('/api/hackatime/hours/approved'),
		]);
		if (totalRes.data) {
			completedHours = Math.round((totalRes.data.totalNowHackatimeHours ?? 0) * 10) / 10;
		}
		if (approvedRes.data) {
			approvedHours = Math.round((approvedRes.data.totalApprovedHours ?? 0) * 10) / 10;
		}
	}

	async function fetchHuddleStatus() {
		try {
			const res = await api.GET('/api/huddles/status', {
				params: { query: { channel: HUDDLE_CHANNEL } },
			});
			if (res.data) {
				huddleActive = !!res.data.active;
				huddleMembers = res.data.memberCount ?? 0;
			}
		} catch {
			huddleActive = false;
		}
	}

	onMount(() => {
		Promise.all([userStore.load(), fetchHours()])
			.then(() => {
				// Pulls today's Hackatime activity into the streak.
				userStore.refreshStreak().catch(() => {});
			})
			.catch(() => {})
			.finally(() => {
				loaded = true;
			});

		fetchProjects().catch(() => {});

		api.GET('/api/hackatime/active-coders-today')
			.then((res) => {
				if (res.data) activeCodersToday = res.data.count;
			})
			.catch(() => {});

		api.GET('/api/streaks/leaderboard', { params: { query: { limit: 7 } } })
			.then((res) => {
				leaderboard = res.data ?? [];
			})
			.catch(() => {
				leaderboard = [];
			});

		api.GET('/api/streaks/today')
			.then((res) => {
				if (!res.data || res.data.qualified) return;
				const remaining = Math.max(0, res.data.qualifyingSeconds - res.data.todaySeconds);
				todayMinutesLeft = Math.max(1, Math.ceil(remaining / 60));
			})
			.catch(() => {});

		fetchHuddleStatus();
		return pollWhileVisible(fetchHuddleStatus, 60_000);
	});
</script>

<h1>Taiyaki</h1>

{#if unlinkedProjects.length > 0}
	<section aria-label="Link Hackatime">
		<h2>Your time isn't being tracked yet</h2>
		<p>
			Link a Hackatime project so the time you spend coding counts toward your hours. You can't ship
			a project until it's linked.
		</p>
		<ul>
			{#each unlinkedProjects as project (project.projectId)}
				<li>
					{project.projectTitle}:
					<a href="/app/projects/{project.projectId}/hackatime">Link Hackatime</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if !loaded}
	<p>Loading…</p>
{:else}
	<dl>
		<dt>Name</dt>
		<dd>{$userStore.userName}</dd>
		<dt>Hours tracked</dt>
		<dd>{completedHours}</dd>
		<dt>Hours approved</dt>
		<dd>{approvedHours}</dd>
		<dt>Current streak</dt>
		<dd>{$userStore.currentStreak} days</dd>
		<dt>Longest streak</dt>
		<dd>{$userStore.longestStreak} days</dd>
	</dl>
{/if}

{#if todayMinutesLeft !== null}
	<p>Code {todayMinutesLeft} more minutes today to keep your streak.</p>
{/if}

{#if huddleActive}
	<p>
		A Slack huddle is live ({huddleMembers} {huddleMembers === 1 ? 'person' : 'people'}).
		<a href={HUDDLE_HREF} target="_blank" rel="noopener noreferrer">Join</a>
	</p>
{/if}

{#if isAdmin}
	<p><a href="/admin" data-sveltekit-reload>Admin</a></p>
{/if}

<h2>Your projects</h2>
{#if $projectsStore.loading}
	<p>Loading…</p>
{:else if $projectsStore.error}
	<p>Couldn't load projects.</p>
{:else if $projectsStore.projects.length === 0}
	<p>No projects yet.</p>
{:else}
	<ul>
		{#each $projectsStore.projects as project (project.projectId)}
			<li>{project.projectTitle}: {(project.nowHackatimeHours ?? 0).toFixed(1)} hours tracked</li>
		{/each}
	</ul>
{/if}
{#if activeCodersToday !== null}
	<p>{activeCodersToday} {activeCodersToday === 1 ? 'person' : 'people'} coding today.</p>
{/if}

<h2>Streaks leaderboard</h2>
{#if leaderboard === null}
	<p>Loading…</p>
{:else if leaderboard.length === 0}
	<p>No streaks yet.</p>
{:else}
	<ol>
		{#each leaderboard as entry (entry.rank)}
			<li value={entry.rank}>{entry.displayName}: {entry.currentStreak} day streak</li>
		{/each}
	</ol>
{/if}

<h2>Upcoming community events</h2>
{#if data.communityEvents === null}
	<p>Couldn't load community events.</p>
{:else if upcomingEvents.length === 0}
	<p>No upcoming events.</p>
{:else}
	<ul>
		{#each upcomingEvents as event (event.communityEventId)}
			<li>{event.name}: {formatEventTime(event)}{isLive(event) ? ' (live now)' : ''}</li>
		{/each}
	</ul>
{/if}
