<script lang="ts">
	// The error page. It has to sit at the root, not in (platform): SvelteKit
	// renders the root +error.svelte for URLs that match no route, and errors
	// from (platform) pages bubble up here too. Only the bare root layout
	// wraps it, so it draws the themed shell ((platform)/+layout) itself.
	import '#lib/theme/theme.css';
	import { page } from '$app/state';

	const notFound = $derived(page.status === 404);
	const code = $derived(String(page.status));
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

	<main class="tk-main lost">
		<!-- data-text draws the white outline (theme.css); (platform)/+layout
		     fills it in for other pages, but this page sits outside it -->
		<h1 class="code" data-text={code}>{code}</h1>

		<div class="tk-paper">
			{#if notFound}
				<h2>page not found</h2>
				<p>We looked everywhere, but there's nothing here. The link might have a typo, or the page moved.</p>
				<p class="path"><span class="tk-tag">{page.url.pathname}</span></p>
			{:else}
				<h2>something went wrong</h2>
				<p>That's on us, not you. Give it a moment and try again.</p>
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
	.lost {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	/* the big number floats on the sky like the landing headline */
	.tk h1.code {
		margin: 8px 0 28px;
		font-size: clamp(120px, 26vw, 220px);
		line-height: 0.9;
		animation: float 5s ease-in-out infinite;
	}

	.tk h1.code::before {
		-webkit-text-stroke-width: 18px;
	}

	.lost .tk-paper {
		width: 100%;
		max-width: 640px;
	}

	.path {
		max-width: 100%;
	}

	/* a long URL wraps instead of running out of the card */
	.path .tk-tag {
		max-width: 100%;
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.lost .tk-actions {
		justify-content: center;
		margin-top: 18px;
	}

	@keyframes float {
		0%,
		100% {
			transform: translateY(0) rotate(-2deg);
		}
		50% {
			transform: translateY(-10px) rotate(1deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.tk h1.code {
			animation: none;
		}
	}
</style>
