<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import Announcements from '#lib/components/announcements/Announcements.svelte';
	import LoadingScene from '#lib/components/LoadingScene.svelte';
	import { preloadProjects } from '#lib/store/projectCache.ts';
	import { userStore } from '#lib/store/userCache.ts';
	import { rememberCrewInvite } from '#lib/store/crewCache.ts';
	import { requireAuth } from '#lib/auth.ts';
	import { api } from '#lib/api/index.ts';
	import * as env from '$app/env/public';
	import { DASHBOARD_ART, SCENE_SIZES, loadPicture } from '#lib/scene.ts';
	// drawn as CSS backgrounds (the dashboard's sidebar, every window's frame)
	import navOutlineUrl from '#lib/assets/hero/nav/outline.webp';
	import navFilledUrl from '#lib/assets/hero/nav/filled.webp';
	import windowUrl from '#lib/assets/hero/window.webp';
	import closeUrl from '#lib/assets/hero/close.webp';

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
	// the dashboard's layers come from DASHBOARD_ART, picked for this screen
	const IMAGES = [navOutlineUrl, navFilledUrl, windowUrl, closeUrl];

	function loadImage(src: string) {
		const img = new Image();
		img.src = src;
		return img.decode().catch(() => {});
	}

	function loadAssets() {
		const everything = Promise.all([
			...FONTS.map((font) => document.fonts.load(font).catch(() => {})),
			...DASHBOARD_ART.map((pic) => loadPicture(pic)),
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
		// a crew invite link survives the sign-in and onboarding redirects
		rememberCrewInvite(page.url);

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

<svelte:head>
	<!-- Start the art the loading screen waits for while the page's code is
	     still downloading, instead of after it runs. Low priority, so the
	     code still comes first. The scene layers name the same AVIF srcset and
	     sizes the dashboard uses, so the browser picks the same file. -->
	{#each DASHBOARD_ART as pic, i (i)}
		<link
			rel="preload"
			as="image"
			type="image/avif"
			imagesrcset={pic.sources.avif}
			imagesizes={SCENE_SIZES}
			fetchpriority="low"
		/>
	{/each}
	{#each IMAGES as src (src)}
		<link rel="preload" as="image" href={src} fetchpriority="low" />
	{/each}
</svelte:head>

{#if ready && !fullScene}
<header class="tk-header">
	<!-- 96px tall (theme.css), so 164px wide; w is the 1x and 2x -->
	<a href="/app" class="tk-logo" aria-label="Taiyaki home"
		><enhanced:img src="#lib/assets/hero/logo.webp?w=328;164" sizes="164px" alt="" /></a
	>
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
