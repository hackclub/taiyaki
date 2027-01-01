<script lang="ts">
	import { page } from '$app/state';
	import { api, type components } from '#lib/api/index.ts';
	import { act, build, DEMO_DATES, demoState } from './jam-demo.ts';

	type Status = components['schemas']['JamStatus'];
	type Member = NonNullable<Status['team']>['members'][number];

	// A note at the top of the dashboard, like "link Hackatime", for every
	// request to join your jam team, with accept and decline right in it. Only
	// people already on the team see them, and only while submissions are
	// open (the only time anyone can ask). refreshKey: re-read when it changes
	// (the dashboard passes the open window, so closing the jam window after
	// answering there clears its notes here too). In demo mode (?jamdemo) the
	// requests come from the sample picked in the jam window's side panel.
	let { refreshKey }: { refreshKey?: unknown } = $props();

	const demo = import.meta.env.DEV && page.url.searchParams.has('jamdemo');

	let real = $state<Status | null>(null);
	let busy = $state<number | null>(null);
	let errors = $state<Record<number, string>>({});

	const status = $derived(demo ? ($demoState ? build($demoState.world, DEMO_DATES).status : null) : real);
	const team = $derived(status?.team ?? null);
	const onTeam = $derived(!!team?.members.find((m) => m.you)?.accepted);
	const requests = $derived(
		status?.phase === 'submissions' && onTeam ? (team?.members.filter((m) => !m.accepted) ?? []) : []
	);

	async function load() {
		if (demo) return;
		const { data } = await api.GET('/api/jam/status');
		if (data) real = data;
	}

	$effect(() => {
		void refreshKey;
		load();
	});

	function errorText(e: unknown, fallback: string) {
		const message = (e as { message?: string | string[] } | undefined)?.message;
		return Array.isArray(message) ? message.join(', ') : (message ?? fallback);
	}

	async function answer(m: Member, accept: boolean) {
		const memberId = m.memberId!;
		delete errors[memberId];
		if (demo) {
			const current = $demoState;
			if (!current) return;
			act(current.world, accept ? { type: 'accept', memberId } : { type: 'remove', memberId });
			demoState.set(current);
			return;
		}
		busy = memberId;
		const { error } = accept
			? await api.PUT('/api/jam/team-members/{memberId}/accept', { params: { path: { memberId } } })
			: await api.DELETE('/api/jam/team-members/{memberId}', { params: { path: { memberId } } });
		if (error)
			errors[memberId] = errorText(error, accept ? "They couldn't be added. Try again." : "That didn't go through. Try again.");
		await load();
		busy = null;
	}
</script>

{#each requests as m (m.memberId)}
	<div class="tk-card note" role="status">
		<p>
			<strong>{m.displayName ?? 'Someone'} wants to join your team!</strong>
			They entered their copy of “{team?.projectTitle}” in the jam.
			{#if team?.full}Your team is already full ({team.maxSize} people).{/if}
			{#if errors[m.memberId!]}<span class="err" role="alert">{errors[m.memberId!]}</span>{/if}
		</p>
		<span class="actions">
			<button
				type="button"
				class="tk-button tk-button--grass"
				disabled={team?.full || busy === m.memberId}
				onclick={() => answer(m, true)}>accept</button
			>
			<button type="button" class="tk-button--ghost" disabled={busy === m.memberId} onclick={() => answer(m, false)}
				>decline</button
			>
		</span>
	</div>
{/each}

<style>
	/* the same card as the "link Hackatime" note on the dashboard */
	.note {
		display: flex;
		align-items: center;
		gap: 8px 18px;
		margin: 0;
		padding: 16px 20px 12px;
		user-select: text;
	}

	.note p {
		margin: 0;
		font-size: 19px;
		line-height: 1.25;
	}

	/* the font has one weight, so the headline stands out by size and colour */
	.note strong {
		display: block;
		font-size: 1.2em;
		color: var(--text-accent);
	}

	.err {
		display: block;
		margin-top: 4px;
		color: var(--danger);
	}

	.actions {
		display: flex;
		flex: none;
		gap: 10px;
	}

	.actions :global(button) {
		margin: 0;
	}

	/* decline: the jam's tan button, like inside the jam window */
	.actions :global(.tk-button--ghost) {
		--box-fill: #e2b979;
		--box-shadow: -6px 5px 0 #c59960;
		color: #fff;
		text-shadow: -2px 1px 0 #b0844b;
		transition: transform 160ms ease;
	}

	.actions :global(.tk-button--ghost:not(:disabled):hover),
	.actions :global(.tk-button--ghost:not(:disabled):focus-visible) {
		--box-fill: #efd3a6;
		filter: drop-shadow(var(--box-shadow));
		transform: translateY(-2px);
	}

	@media (prefers-reduced-motion: reduce) {
		.actions :global(.tk-button--ghost) {
			transition: none;
		}

		.actions :global(.tk-button--ghost:not(:disabled):hover) {
			transform: none;
		}
	}

	@media (max-width: 760px) {
		.note {
			flex-direction: column;
			align-items: flex-start;
		}

		.note p {
			font-size: 17px;
		}
	}
</style>
