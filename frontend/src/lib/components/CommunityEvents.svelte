<script lang="ts">
	import { onMount } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { pollWhileVisible } from '#lib/perf.ts';
	import { parseInlineMarkdown } from '#lib/markdown.ts';

	type CommunityEvent = components['schemas']['CommunityEventResponse'];

	let allEvents = $state<CommunityEvent[]>([]);
	let loaded = $state(false);
	let now = $state(new Date());
	const events = $derived(allEvents.filter((e) => new Date(e.end) >= now));

	function isLive(event: CommunityEvent) {
		return new Date(event.start) <= now && new Date(event.end) >= now;
	}

	function formatWhen(event: CommunityEvent) {
		const start = new Date(event.start);
		const end = new Date(event.end);
		const day = start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
		const from = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
		const to = end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
		return `${day}, ${from} – ${to}`;
	}

	onMount(() => {
		api.GET('/api/community-events')
			.then(({ data }) => {
				if (data) allEvents = data;
			})
			.catch(() => {})
			.finally(() => {
				loaded = true;
			});

		// Keeps the live/upcoming status current.
		return pollWhileVisible(() => {
			now = new Date();
		}, 60000);
	});
</script>

<!-- shown in the dashboard's community window; /app/community redirects there -->
<div>
	<h1 class="title">Community events</h1>

	{#if !loaded}
		<p>Loading…</p>
	{:else if events.length === 0}
		<p>No upcoming events</p>
	{:else}
		<ul>
			{#each events as event (event.communityEventId)}
				<li>
					<h2>{event.name}{isLive(event) ? ' (live now)' : ''}</h2>
					<p>{formatWhen(event)}</p>
					{#if event.tagline}
						<p>{event.tagline}</p>
					{/if}
					{#if event.description}
						<p>{@html parseInlineMarkdown(event.description)}</p>
					{/if}
					{#if event.joinInfo}
						<p>{@html parseInlineMarkdown(event.joinInfo)}</p>
					{/if}
					{#if event.actionUrl && isLive(event)}
						<p>
							<a href={event.actionUrl} target="_blank" rel="noopener noreferrer">
								{event.actionLabel || 'Join now'}
							</a>
						</p>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	/* smaller than the usual window heading, so it stays on one line in the
	   narrow window */
	.title {
		font-size: clamp(32px, 3.6vw, 48px);
		white-space: nowrap;
	}
</style>
