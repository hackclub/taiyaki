<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import Announcements from '#lib/components/announcements/Announcements.svelte';
	import LoadingScene from '#lib/components/LoadingScene.svelte';
	import { preloadProjects } from '#lib/store/projectCache.ts';
	import { userStore } from '#lib/store/userCache.ts';
	import { requireAuth } from '#lib/auth.ts';
	import { api } from '#lib/api/index.ts';
	import * as env from '$app/env/public';

	let authed = $state(false);
	// The loading screen stays up for at least this long and then fades, so a
	// fast sign-in doesn't flash it on and off.
	const MIN_LOADING_MS = 900;
	let minLoadingDone = $state(false);
	// It also waits for the fonts and the dashboard's art, so the page appears
	// complete in one go (no fallback-font flash, no pictures popping in). If
	// something is slow or missing, it stops waiting after this long.
	const MAX_ASSET_WAIT_MS = 8000;
	let assetsReady = $state(false);
	const ready = $derived(authed && minLoadingDone && assetsReady);

	const FONTS = ['1em "Taiyaki"', '1em "Taiyaki Outline"'];
	const IMAGES = [
		'/hero/scene/sky.webp',
		'/hero/scene/grass.webp',
		'/hero/scene/sign.png',
		'/hero/nav/full-outline.png',
		'/hero/nav/full-filled.png',
		'/hero/window.webp',
		'/hero/close.webp',
	];

	function loadImage(src: string) {
		const img = new Image();
		img.src = src;
		return img.decode().catch(() => {});
	}

	function loadAssets() {
		const everything = Promise.all([
			...FONTS.map((font) => document.fonts.load(font).catch(() => {})),
			...IMAGES.map(loadImage),
		]);
		const giveUp = new Promise((resolve) => setTimeout(resolve, MAX_ASSET_WAIT_MS));
		return Promise.race([everything, giveUp]).then(() => (assetsReady = true));
	}

	let { children } = $props();

	// Focused flows (onboarding, ship submission) hide the nav.
	const showNav = $derived(
		!page.url.pathname.startsWith('/app/onboarding') &&
			!/^\/app\/projects\/[^/]+\/ship(\/|$)/.test(page.url.pathname),
	);

	// The dashboard is a full-screen scene with the nav drawn into it, so it
	// skips the header. Other pages keep just the logo as the way home.
	const isHome = $derived(page.url.pathname === '/app');
	// Onboarding also fills the screen with its own scene and window.
	const fullScene = $derived(isHome || page.url.pathname.startsWith('/app/onboarding'));

	onMount(async () => {
		setTimeout(() => (minLoadingDone = true), MIN_LOADING_MS);
		loadAssets();

		// Check auth and onboarding in parallel
		const [authResult, onboardingRes] = await Promise.all([
			requireAuth(),
			env.PUBLIC_ENABLE_ONBOARDING === 'true' && !page.url.pathname.startsWith('/app/onboarding')
				? api.GET('/api/user/auth/onboarding-status')
				: Promise.resolve(null),
		]);

		if (!authResult) return;

		// These redirects replace the history entry: this check only runs once,
		// so going back to the page we left would skip it.

		// If onboarding is disabled, redirect away from onboarding pages
		if (env.PUBLIC_ENABLE_ONBOARDING !== 'true' && page.url.pathname.startsWith('/app/onboarding')) {
			await goto('/app', { replace: true });
		}

		// Redirect to onboarding if not completed
		if (onboardingRes && onboardingRes.data && !onboardingRes.data.onboardComplete) {
			await goto('/app/onboarding', { replace: true });
		}

		// This layout stays mounted through those redirects (they're all under
		// /app), so this runs only once: the user is signed in either way, and
		// the page they land on can show.
		authed = true;
		userStore.load();
		preloadProjects();
	});
</script>

{#if ready && !fullScene}
<header class="tk-header">
	<a href="/app" class="tk-logo"><img src="/hero/logo.webp" alt="Taiyaki home" /></a>
</header>
{/if}

<main class:tk-main={ready && !fullScene}>
	{#if ready}
		{#if showNav && !isHome}
			<Announcements />
		{/if}
		{@render children()}
	{:else}
		<div class="loading" out:fade={{ duration: 400 }}>
			<LoadingScene />
		</div>
	{/if}
</main>

<style>
	/* The loading scene (sky, grass, a cat and a bouncing "loading...") covers
	   everything while signing in and while the fonts and art load, then fades
	   out over the dashboard instead of blinking off. */
	.loading {
		position: fixed;
		inset: 0;
		z-index: 20;
		pointer-events: none;
	}
</style>
