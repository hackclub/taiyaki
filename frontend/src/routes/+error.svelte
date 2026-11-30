<script lang="ts">
	// The error page. It has to sit at the root, not in (platform): SvelteKit
	// renders the root +error.svelte for URLs that match no route, and errors
	// from (platform) pages bubble up here too. Only the bare root layout
	// wraps it, so it draws the themed shell ((platform)/+layout) itself.
	import '#lib/theme/theme.css';
	import PlayingPossum from '#lib/components/PlayingPossum.svelte';
	import { page } from '$app/state';

	const notFound = $derived(page.status === 404);
	const heading = $derived(notFound ? 'Playing possum' : 'Something broke');
</script>

<svelte:head>
	<link rel="icon" href="/icon.png" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-icon.png" />
	<title>{notFound ? 'Not found' : 'Error'} — Taiyaki</title>
</svelte:head>

<div class="tk">
	<header class="tk-header">
		<!-- 96px tall (theme.css), so 164px wide; w is the 1x and 2x -->
		<a href="/" class="tk-logo" aria-label="Taiyaki"
			><enhanced:img src="#lib/assets/hero/logo.webp?w=328;164" sizes="164px" alt="" /></a
		>
	</header>

	<main class="tk-main">
		<div class="tk-paper lost">
			<PlayingPossum />

			<span class="tk-tag">error {page.status}</span>
			<h1>{heading}</h1>

			{#if notFound}
				<p>This page isn't really here. The link might have a typo, or the page moved.</p>
			{:else}
				<p>The possum fainted from the shock. Give it a moment and try again.</p>
				{#if page.error?.message}
					<p class="tk-muted">{page.error.message}</p>
				{/if}
			{/if}

			<div class="tk-actions">
				<a href="/" class="tk-button">take me home</a>
				<a href="/app" class="tk-button tk-button--ghost">to the dashboard</a>
			</div>
		</div>
	</main>

	<div class="tk-ground" aria-hidden="true"></div>
</div>

<style>
	/* .tk-paper.lost outranks theme.css's `.tk-main > .tk-paper` margin */
	.tk-paper.lost {
		max-width: 680px;
		margin: 0 auto;
		text-align: center;
	}

	.lost h1 {
		margin-top: 12px;
	}

	.lost .tk-actions {
		justify-content: center;
		margin-top: 18px;
	}
</style>
