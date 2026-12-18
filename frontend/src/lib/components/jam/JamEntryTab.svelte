<script lang="ts">
	import { api, type components } from '#lib/api/index.ts';
	import JamGamePage from './JamGamePage.svelte';
	import JamFaq from './JamFaq.svelte';
	import type { DemoAction, DemoTeamMatch } from './jam-demo.ts';
	import { JAM_THEME } from './jam-game.ts';

	type Status = components['schemas']['JamStatus'];
	type Entry = components['schemas']['JamGalleryEntry'];
	type Project = Status['projects'][number];
	type Team = NonNullable<Status['team']>;

	// The jam window's "your entry" tab: enter one of your shipped jam
	// projects, or join a team. A team ships one copy of the game each, all
	// with the same GitHub repo and playable link. The first to enter puts the
	// game in the gallery; when anyone else tries to enter the same game, the
	// server answers 409 with that entry (teamMatch), and we ask whether
	// they're on that team. Saying yes sends a join request, which someone on
	// the team accepts here. Teams are at most 3. See docs/game-jam.md.
	let {
		status,
		entries,
		demo = false,
		when,
		openWindow,
		reload,
		demoAction,
	}: {
		status: Status;
		entries: Entry[];
		demo?: boolean;
		when: (iso: string | undefined) => string;
		openWindow: (e: MouseEvent, state: App.PageState) => void;
		reload: () => Promise<void>;
		/** demo mode: what the buttons do instead of calling the server */
		demoAction?: (action: DemoAction) => DemoTeamMatch | null;
	} = $props();

	type TeamMatch = DemoTeamMatch;

	const phase = $derived(status.phase);
	const open = $derived(phase === 'submissions');

	// the theme, at the top of the tab once the jam's started
	const showTheme = $derived(phase !== 'before');

	let busy = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);
	// the project that turned out to match a game already in the jam
	let match = $state<{ projectId: number; team: TeamMatch } | null>(null);
	let declined = $state(false);

	const list = (names: string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

	function errorText(e: unknown, fallback: string) {
		const message = (e as { message?: string | string[] } | undefined)?.message;
		return Array.isArray(message) ? message.join(', ') : (message ?? fallback);
	}

	async function run(key: string, action: () => Promise<{ error?: unknown }>, fallback: string) {
		busy = key;
		errorMsg = null;
		const { error } = await action();
		if (error) errorMsg = errorText(error, fallback);
		await reload();
		busy = null;
		return !error;
	}

	async function enter(p: Project) {
		busy = `enter-${p.projectId}`;
		errorMsg = null;
		match = null;
		declined = false;
		if (demoAction) {
			const teamMatch = demoAction({ type: 'enter', projectId: p.projectId });
			if (teamMatch) match = { projectId: p.projectId, team: teamMatch };
			busy = null;
			return;
		}
		const { error } = await api.POST('/api/jam/entries', { body: { projectId: p.projectId } });
		const teamMatch = (error as { teamMatch?: TeamMatch } | undefined)?.teamMatch;
		if (teamMatch) {
			match = { projectId: p.projectId, team: teamMatch };
		} else if (error) {
			errorMsg = errorText(error, "That game couldn't be entered. Try again.");
		}
		await reload();
		busy = null;
	}

	async function join() {
		if (!match) return;
		const { projectId, team } = match;
		if (demoAction) {
			demoAction({ type: 'join', projectId });
			match = null;
			return;
		}
		const ok = await run(
			'join',
			() =>
				api.POST('/api/jam/entries/{entryId}/team', {
					params: { path: { entryId: team.entryId } },
					body: { projectId },
				}),
			"Your request didn't send. Try again."
		);
		if (ok) match = null;
	}

	function withdraw(p: Project) {
		const onTeam = (status.team?.members.length ?? 1) > 1;
		const message = onTeam
			? 'Take yourself out of the jam? Your team keeps the game in, and the next teammate takes it over.'
			: 'Take this game out of the jam?';
		if (!confirm(message)) return;
		if (demoAction) return void demoAction({ type: 'withdraw' });
		run(
			`p-${p.projectId}`,
			() => api.DELETE('/api/jam/entries/{entryId}', { params: { path: { entryId: p.entryId! } } }),
			"It couldn't be withdrawn. Try again."
		);
	}

	function removeMember(memberId: number, question: string | null, fallback: string) {
		if (question && !confirm(question)) return;
		if (demoAction) return void demoAction({ type: 'remove', memberId });
		run(
			`m-${memberId}`,
			() => api.DELETE('/api/jam/team-members/{memberId}', { params: { path: { memberId } } }),
			fallback
		);
	}

	function accept(memberId: number) {
		if (demoAction) return void demoAction({ type: 'accept', memberId });
		run(
			`m-${memberId}`,
			() => api.PUT('/api/jam/team-members/{memberId}/accept', { params: { path: { memberId } } }),
			"They couldn't be added. Try again."
		);
	}

	const name = (m: Team['members'][number]) => (m.you ? 'you' : (m.displayName ?? 'a taiyaki bean'));
	const accepted = $derived(status.team?.members.filter((m) => m.accepted) ?? []);
	const pending = $derived(status.team?.members.filter((m) => !m.accepted) ?? []);
	const meOnTeam = $derived(status.team?.members.find((m) => m.you));

	// One game per person: once you've a game in the jam (entered, on a team,
	// or asked to join one), your other projects can't be entered.
	const hasGame = $derived(!!status.team || status.projects.some((p) => p.membership));

	// your game as it shows in the gallery, once you've entered or joined one
	const myGame = $derived(
		entries.find((e) => e.entryId === status.team?.entryId) ?? entries.find((e) => e.mine) ?? null
	);
</script>

<section class="enter">
	{#if showTheme}
		<div class="theme-section">
			<h2 class="theme-label">this jam's theme</h2>
			<p class="theme-box">{JAM_THEME}</p>
		</div>
	{/if}

	{#if myGame}
		<div class="mine">
			<h2 class="mine-head">how everyone sees your game</h2>
			<JamGamePage entry={myGame} {demo} {openWindow} />
		</div>
	{/if}

	{#if errorMsg}
		<p class="tk-card" role="alert">{errorMsg}</p>
	{/if}

	{#if status.team && (accepted.length > 1 || pending.length > 0)}
		<div class="tk-card team" aria-labelledby="jam-team">
			<h3 id="jam-team">your team · {status.team.projectTitle}</h3>
			<!-- the teammates, with "leave team" on the right, outside their chips
			     (only for someone who joined, not whoever entered it) -->
			<div class="team-row">
				<ul class="members">
					{#each accepted as m (m.memberId ?? 'first')}
						<li>
							{#if m.avatarUrl}<img src={m.avatarUrl} alt="" class="avatar" referrerpolicy="no-referrer" />{/if}
							<span class="who">{name(m)}</span>
						</li>
					{/each}
				</ul>
				{#if meOnTeam && meOnTeam.memberId !== null && meOnTeam.accepted && open}
					<button
						type="button"
						class="tk-button--ghost leave"
						disabled={busy === `m-${meOnTeam.memberId}`}
						onclick={() =>
							removeMember(
								meOnTeam.memberId!,
								"Leave the team? The game stays in the jam without you.",
								"You couldn't leave the team. Try again."
							)}>leave team</button
					>
				{/if}
			</div>

			{#if pending.length > 0}
				<h4>asking to join</h4>
				<!-- one row per request: who's asking in a chip, accept and decline
				     on the right, outside it -->
				<ul class="requests">
					{#each pending as m (m.memberId)}
						<li>
							<span class="chip">
								{#if m.avatarUrl}<img src={m.avatarUrl} alt="" class="avatar" referrerpolicy="no-referrer" />{/if}
								<span class="who">{name(m)} <span class="tk-muted">with “{m.projectTitle}”</span></span>
							</span>
							{#if open && meOnTeam?.accepted}
								<span class="answer">
									<button
										type="button"
										class="tk-button tk-button--grass"
										disabled={status.team.full || busy === `m-${m.memberId}`}
										onclick={() => accept(m.memberId!)}>accept</button
									>
									<button
										type="button"
										class="tk-button--ghost"
										disabled={busy === `m-${m.memberId}`}
										onclick={() => removeMember(m.memberId!, null, "Their request couldn't be declined. Try again.")}
										>decline</button
									>
								</span>
							{/if}
						</li>
					{/each}
				</ul>
				{#if status.team.full}
					<p class="tk-muted small">Your team is full ({status.team.maxSize} people).</p>
				{/if}
			{/if}
		</div>
	{/if}

	{#if status.projects.length === 0}
		<div class="tk-card">
			<p>
				{phase === 'before'
					? 'Once the jam starts, make a new project for your game and it will show up here.'
					: open
						? "You haven't made a project since the jam started."
						: "You didn't make a project during the jam. You can still play everyone's games!"}
			</p>
			{#if open}
				<a
					class="tk-button tk-button--grass"
					href="/app?window=new-project"
					onclick={(e) => openWindow(e, { window: 'new-project' })}>start a new project</a
				>
			{/if}
		</div>
	{:else}
		<!-- each project is a card like the "no project yet" one: its name, then
		     where it stands and what you can do with it -->
		<ul class="projects">
			{#each status.projects as p (p.projectId)}
				{@const m = p.membership}
				<li class="tk-card">
					<div class="row">
						<span class="title">{p.projectTitle}</span>
						{#if m && !m.accepted}
							<span class="tk-tag tk-tag--warn">waiting for the “{m.teamGameTitle}” team</span>
							{#if open}
								<button
									type="button"
									class="tk-button--ghost"
									disabled={busy === `m-${m.memberId}`}
									onclick={() => removeMember(m.memberId, null, "Your request couldn't be cancelled. Try again.")}
									>cancel request</button
								>
							{/if}
						{:else if m && m.accepted}
							<span class="tk-tag tk-tag--grass">on the “{m.teamGameTitle}” team</span>
						{:else if p.entryId !== null}
							<span class="tk-tag tk-tag--grass">entered!</span>
							{#if open}
								<button
									type="button"
									class="tk-button--ghost"
									disabled={busy === `p-${p.projectId}`}
									onclick={() => withdraw(p)}>withdraw</button
								>
							{/if}
						{:else if !p.shipped}
							<span class="tk-tag tk-tag--warn">not shipped yet</span>
							{#if open}
								<a
									class="tk-button"
									href="/app?window=ship&project={p.projectId}"
									onclick={(e) => openWindow(e, { window: 'ship', projectId: p.projectId, step: 'presubmit' })}
									>ship it first</a
								>
							{/if}
						{:else if open && hasGame}
							<span class="tk-muted">one game per person</span>
						{:else if open}
							<button
								type="button"
								class="tk-button tk-button--grass"
								disabled={busy === `enter-${p.projectId}`}
								onclick={() => enter(p)}>{busy === `enter-${p.projectId}` ? 'entering…' : 'enter it'}</button
							>
						{:else}
							<span class="tk-muted">not entered</span>
						{/if}
					</div>

					{#if match && match.projectId === p.projectId}
						{@const t = match.team}
						<div class="tk-card match" role="region" aria-label="Team match">
							{#if t.yours}
								<p>
									You've already entered this game as “{t.projectTitle}”. Two entries can't share a repo and
									playable link, so this copy stays out.
								</p>
							{:else if declined}
								<p>
									Then this copy can't go in on its own: “{t.projectTitle}” already has the same repo and playable
									link. If that's a mistake, check your project's links and try again.
								</p>
								<button type="button" class="tk-button--ghost" onclick={() => (declined = false)}>back</button>
							{:else if t.full}
								<p>
									“{t.projectTitle}” by {list(t.makers)} has the same repo and playable link, but their team is full
									({status.team?.maxSize ?? 3} people).
								</p>
							{:else}
								<p>
									<strong>“{t.projectTitle}”</strong> by {list(t.makers)} is already in the jam with the same repo
									and playable link. Are you on their team?
								</p>
								<p class="actions">
									<button
										type="button"
										class="tk-button tk-button--grass"
										disabled={busy === 'join'}
										onclick={join}>{busy === 'join' ? 'asking…' : 'yes, ask to join'}</button
									>
									<button type="button" class="tk-button--ghost" onclick={() => (declined = true)}>no</button>
								</p>
								<p class="tk-muted small">Someone on their team accepts you from their own “your entry” tab.</p>
							{/if}
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<p class="lead first">
		make a game during the jam, ship it, and then submit it to the gallery. projects created from december 13th
		12:00pm et to december 20th, 12:00pm et are eligible. only those who have submitted a game to the jam can vote.
	</p>
	<p class="lead">
		teams can only be up to 3 and you must ship your own copy of the github repo and playable link. your teammates
		will be prompted to join your team once they submit to the jam. the person who ships first approves their
		teammates to join.
	</p>

	<h2 class="faq-head">questions</h2>
	<JamFaq />
</section>

<style>
	.mine {
		margin-bottom: 36px;
	}

	.mine-head {
		margin: 0 0 16px;
		font-size: 22px;
	}

	.faq-head {
		margin: 24px 0 8px;
		font-size: 22px;
	}

	.lead.first {
		margin-top: 40px;
	}

	/* the theme: a label, then the theme in the same tan box as the info tab's
	   "How this works" (square corners, crisp taiyaki outline) */
	.theme-section {
		margin: 0 0 32px;
	}

	/* in the paragraphs' dark brown, not the theme's light blue heading
	   colour, which washes out on the tan page */
	.theme-label {
		margin: 0 0 12px;
		font-size: 26px;
		color: inherit;
		text-shadow: none;
		-webkit-text-stroke: 0;
	}

	.theme-box {
		display: inline-block;
		margin: 0;
		padding: 0.35em 1em 0.25em;
		border: clamp(5px, 0.8vw, 8px) solid #c59960;
		border-radius: 2px;
		background: #e2b979;
		font: clamp(26px, 4vw, 40px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow: -2px 1px 0 #b0844b;
	}

	.lead {
		max-width: 62ch;
	}

	.team {
		margin-bottom: 24px;
	}

	.team h3 {
		margin: 0 0 8px;
	}

	.team h4 {
		margin: 16px 0 6px;
		font-size: 19px;
		color: var(--ink);
	}

	/* teammates side by side, each a small chip only as wide as its name,
	   instead of a full-width row each */
	.members {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.members li {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin: 0;
		padding: 6px 12px;
		border: 2px solid #e1b779;
		border-radius: 10px 8px 9px 11px;
		background: #fff8ec;
	}

	.members :global(button),
	.projects :global(.tk-button),
	.projects :global(.tk-button--ghost) {
		margin: 0;
	}

	.who {
		font-size: 20px;
	}

	.team-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 16px;
	}

	.team-row .leave {
		margin: 0 0 0 auto;
	}

	/* requests: one row each, the chip on the left and accept / decline on
	   the right (under the chip only when the window's too narrow) */
	.requests {
		display: grid;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.requests li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	/* the same chip as a teammate's */
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px 10px;
		padding: 6px 12px;
		border: 2px solid #e1b779;
		border-radius: 10px 8px 9px 11px;
		background: #fff8ec;
	}

	.answer {
		display: flex;
		gap: 10px;
		margin-left: auto;
	}

	.answer :global(button) {
		margin: 0;
	}

	.avatar {
		width: 30px;
		height: 30px;
		border: 2px solid #e1b779;
		border-radius: 14%;
		object-fit: cover;
	}

	.small {
		margin: 8px 0 0;
		font-size: 16px;
	}

	.projects {
		display: grid;
		gap: 18px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* keeps the theme's 10px left margin for cards, so these line up with
	   (and are as wide as) the team card above */
	.projects li {
		display: block;
		margin: 0 0 0 10px;
	}

	/* the name and its tag on the left, the button on the right (it wraps
	   under them only when the window's too narrow) */
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 14px;
	}

	.title {
		flex: 0 1 auto;
		font-size: 22px;
		overflow-wrap: anywhere;
	}

	.row > :global(button),
	.row > a {
		margin-left: auto !important;
	}

	.row .tk-tag {
		margin: 0;
	}

	.match {
		margin: 14px 0 6px;
	}

	.match p {
		margin: 0 0 10px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px 14px;
	}
</style>
