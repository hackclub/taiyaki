<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { pollWhileVisible } from '#lib/perf.ts';
	import Avatar from '#lib/components/Avatar.svelte';

	type Goal = components['schemas']['ShipGoalResponse'];

	// The dashboard's ship goal: a community challenge from GET /api/ship-goal
	// (right now: ship 500 reviewed hours in a week and the core team gets water
	// ballooned). It sits left of the song CD in the top-right corner, short
	// enough to stay clear of the name sign. The minus shrinks it to a pill, and
	// that choice is remembered.
	const POLL_MS = 60_000;
	// Stays up a week past the deadline: ships made in time can still be
	// approved, and people will want to see how it ended.
	const LINGER_MS = 7 * 24 * 60 * 60 * 1000;
	const COLLAPSE_KEY = 'shipGoal.collapsed';
	const PHONE = '(max-width: 760px)';

	let goal = $state<Goal | null>(null);
	let now = $state(Date.now());
	let collapsed = $state(readCollapsed());

	const end = $derived(goal ? new Date(goal.endsAt).getTime() : 0);
	const visible = $derived(goal !== null && now < end + LINGER_MS);
	const ended = $derived(now >= end);
	const reached = $derived(!!goal && goal.approvedHours >= goal.targetHours);
	const approvedPct = $derived(goal ? Math.min(100, (goal.approvedHours / goal.targetHours) * 100) : 0);
	const pendingPct = $derived(
		goal ? Math.min(100 - approvedPct, (goal.pendingHours / goal.targetHours) * 100) : 0,
	);
	const hoursLeft = $derived(goal ? Math.max(0, goal.targetHours - goal.approvedHours) : 0);

	const countdown = $derived.by(() => {
		const s = Math.floor(Math.max(0, end - now) / 1000);
		return [
			{ n: Math.floor(s / 86400), unit: 'd' },
			{ n: Math.floor((s % 86400) / 3600), unit: 'h' },
			{ n: Math.floor((s % 3600) / 60), unit: 'm' },
			{ n: s % 60, unit: 's' },
		];
	});

	const deadline = $derived(
		goal
			? new Date(goal.endsAt).toLocaleString(undefined, {
					month: 'short',
					day: 'numeric',
					hour: 'numeric',
					minute: '2-digit',
				})
			: '',
	);

	// The viewer's last choice wins; otherwise phones start with the pill, since
	// the open card would cover a lot of the scene there.
	function readCollapsed() {
		try {
			const saved = localStorage.getItem(COLLAPSE_KEY);
			if (saved !== null) return saved === '1';
		} catch {
			// storage blocked: fall back to the screen-size default
		}
		return typeof matchMedia !== 'undefined' && matchMedia(PHONE).matches;
	}

	function setCollapsed(value: boolean) {
		collapsed = value;
		try {
			localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0');
		} catch {
			// storage blocked: it still toggles for this visit
		}
	}

	function load() {
		api.GET('/api/ship-goal')
			.then(({ data }) => {
				if (data) goal = data;
			})
			.catch(() => {});
	}

	function fmt(n: number) {
		return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
	}

	onMount(() => {
		load();
		const stopPolling = pollWhileVisible(load, POLL_MS);
		const tick = setInterval(() => (now = Date.now()), 1000);
		return () => {
			stopPolling();
			clearInterval(tick);
		};
	});
</script>

{#if goal && visible}
	{#if collapsed}
		<button
			type="button"
			class="pill"
			onclick={() => setCollapsed(false)}
			aria-label="Open the ship goal: {fmt(goal.approvedHours)} of {goal.targetHours} hours"
		>
			<span class="faces-small" aria-hidden="true">
				{#each goal.members as m (m.slackId)}
					<Avatar src={m.avatarUrl} size="30px" loading="eager" />
				{/each}
			</span>
			<span class="pill-hours">{fmt(goal.approvedHours)}<small>/{goal.targetHours}h</small></span>
		</button>
	{:else}
		<section class="card" class:reached aria-label="Ship goal">
			<div class="top">
				<h2><span aria-hidden="true">🎈</span> {goal.title}</h2>
				<button type="button" class="tk-plain min" onclick={() => setCollapsed(true)} aria-label="Minimize the ship goal"
					>&minus;</button
				>
			</div>

			<div class="middle">
				<ul class="faces">
					{#each goal.members as m (m.slackId)}
						<li>
							<Avatar src={m.avatarUrl} size="42px" alt={m.name} loading="eager" />
							<span>{m.name}</span>
						</li>
					{/each}
				</ul>
				<div class="tally">
					<p><strong>{fmt(goal.approvedHours)}</strong>/{goal.targetHours}h</p>
					<p class="small">
						{#if goal.pendingHours > 0}~{fmt(goal.pendingHours)}h in review{:else}approved{/if}
					</p>
				</div>
			</div>

			<div
				class="bar"
				role="progressbar"
				aria-label="Approved hours"
				aria-valuemin={0}
				aria-valuemax={goal.targetHours}
				aria-valuenow={goal.approvedHours}
			>
				<span class="fill" style:width="{approvedPct}%"></span>
				<span class="pending" style:left="{approvedPct}%" style:width="{pendingPct}%"></span>
			</div>

			<div class="status">
				<p>
					{#if reached}
						goal hit! grab the balloons 💦
					{:else if ended}
						time's up
					{:else}
						<b>{fmt(hoursLeft)}h</b> to go
					{/if}
				</p>
				{#if !ended}
					<ol class="clock" aria-label="Time left">
						{#each countdown as c (c.unit)}
							<li><b>{c.n}</b>{c.unit}</li>
						{/each}
					</ol>
				{/if}
			</div>

			<p class="small rules">
				{#if ended && !reached}
					ships made in time still count once they're reviewed ·
				{:else}
					ship {goal.targetHours} reviewed hours by {deadline} ·
				{/if}
				<a href={goal.messageUrl} target="_blank" rel="noopener noreferrer">the message ↗</a>
			</p>
		</section>
	{/if}
{/if}

<style>
	/* A cream board with the navbar's tan outline, like the song CD's box: the
	   theme's soft, uneven corners and slight tilt, drawn behind the content so
	   the text stays level. Wide and short, so it ends above the name sign. */
	.card {
		--outline: #cd9856;
		--tan: #e1b778;
		--brown: #5b4630;
		--brown-soft: #9a7a52;
		position: relative;
		isolation: isolate;
		width: min(400px, calc(100vw - 24px));
		padding: 14px 20px 12px;
		color: var(--brown);
		font-size: 17px;
		line-height: 1.2;
		filter: drop-shadow(0 6px 14px rgb(0 40 70 / 0.28));
		pointer-events: auto;
		user-select: text;
		animation: pop-in 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.card::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: #fffaf0;
		border: 6px solid var(--outline);
		border-radius: 16px 13px 15px 17px / 15px 17px 13px 16px;
		transform: rotate(-0.4deg);
	}

	:global(.tk) .card p {
		margin: 0;
	}

	.top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}

	:global(.tk) .card h2 {
		margin: 0;
		font-size: 23px;
		line-height: 1.05;
		color: #b07a3a;
	}

	:global(.tk) .min {
		padding: 0 2px;
		font-size: 30px;
		font-style: normal;
		line-height: 0.6;
		color: var(--outline);
		text-decoration: none;
	}

	:global(.tk) .min:hover {
		color: var(--brown);
	}

	.middle {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		margin: 8px 0 6px;
	}

	.faces {
		display: flex;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.faces li {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		min-width: 46px;
		font-size: 14px;
	}

	.faces li:nth-child(odd) :global(img) {
		animation: bob 3.2s ease-in-out infinite;
	}

	.faces li:nth-child(even) :global(img) {
		animation: bob 3.2s ease-in-out -1.6s infinite;
	}

	.tally {
		text-align: right;
		color: var(--brown-soft);
	}

	.tally strong {
		font-size: 36px;
		line-height: 1;
		color: var(--brown);
		font-variant-numeric: tabular-nums;
	}

	:global(.tk) .small {
		font-size: 14px;
		color: var(--brown-soft);
	}

	/* water filling up a tan trough; hours still in review are striped after it */
	.bar {
		position: relative;
		height: 16px;
		overflow: hidden;
		background: #f3e3c4;
		border: 3px solid var(--tan);
		border-radius: 9px 7px 8px 10px / 8px 10px 7px 9px;
	}

	.fill,
	.pending {
		position: absolute;
		top: 0;
		bottom: 0;
		transition:
			width 600ms ease,
			left 600ms ease;
	}

	.fill {
		left: 0;
		background: linear-gradient(180deg, var(--sky) 0%, var(--sky-deep) 100%);
	}

	.reached .fill {
		background: linear-gradient(180deg, var(--grass) 0%, var(--grass-deep) 100%);
	}

	.pending {
		background: repeating-linear-gradient(-45deg, #b5ddf8 0 5px, var(--sky-pale) 5px 10px);
	}

	.status {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 10px;
		margin: 7px 0 5px;
	}

	.status b {
		font-variant-numeric: tabular-nums;
	}

	.clock {
		display: flex;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.clock li {
		min-width: 42px;
		padding: 3px 6px 1px;
		background: var(--tan);
		border-radius: 9px 7px 8px 10px / 8px 10px 7px 9px;
		color: #fff;
		font-size: 13px;
		text-align: center;
		text-shadow: 0 1px 0 #a9773f;
	}

	.clock b {
		margin-right: 1px;
		font-size: 19px;
	}

	:global(.tk) .rules a {
		color: #b07a3a;
	}

	/* the shrunk version: faces and the running total, in the same tan-outlined
	   box as the song CD. :global(.tk) beats the theme's button rules. */
	:global(.tk) .pill {
		--box-fill: #fffaf0;
		--box-shadow: 0 0 0 transparent;
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		padding: 12px 18px 10px 14px;
		font: 22px / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #5b4630;
		pointer-events: auto;
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	:global(.tk) .pill::before {
		border: 6px solid #cd9856;
		border-radius: 14px 12px 13px 15px / 13px 15px 12px 14px;
	}

	:global(.tk) .pill:hover,
	:global(.tk) .pill:focus-visible {
		transform: scale(1.05);
	}

	:global(.tk) .pill:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 3px;
	}

	.faces-small {
		display: flex;
	}

	.faces-small :global(img + img) {
		margin-left: -5px;
	}

	.pill-hours {
		font-variant-numeric: tabular-nums;
	}

	.pill-hours small {
		font-size: 16px;
		color: #9a7a52;
	}

	@keyframes pop-in {
		from {
			opacity: 0;
			transform: translateY(-8px) scale(0.96);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes bob {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-3px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.card,
		.faces li :global(img) {
			animation: none;
		}

		:global(.tk) .pill {
			transition: none;
		}
	}
</style>
