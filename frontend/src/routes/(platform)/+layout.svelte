<script lang="ts">
	import '#lib/theme/theme.css';
	import { page } from '$app/state';

	let { children } = $props();

	// The landing draws its own full-screen artwork; every other page gets the
	// themed shell. /app adds its nav header in app/+layout.svelte.
	const isLanding = $derived(page.url.pathname === '/');
	const isApp = $derived(page.url.pathname === '/app' || page.url.pathname.startsWith('/app/'));
	// The dashboard and onboarding cover the screen with their own scene (sky
	// and ground), so the shell skips its own and doesn't download them.
	const ownScene = $derived(page.url.pathname === '/app' || page.url.pathname.startsWith('/app/onboarding'));

	// Outlined headings draw their outline as a copy of their own text behind
	// them (theme.css reads it from data-text), so keep that attribute in step
	// with every h1's text, including ones that show up later in windows.
	let shell = $state<HTMLElement>();

	$effect(() => {
		if (!shell) return;
		const root = shell;
		const sync = () => {
			for (const h1 of root.querySelectorAll('h1')) {
				const text = h1.textContent?.trim() ?? '';
				if (h1.dataset.text !== text) h1.dataset.text = text;
			}
		};
		sync();
		// attributes aren't watched, so setting data-text doesn't retrigger this
		const observer = new MutationObserver(sync);
		observer.observe(root, { childList: true, subtree: true, characterData: true });
		return () => observer.disconnect();
	});
</script>

<svelte:head>
	<link rel="icon" href="/icon.png" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-icon.png" />
	<title>Taiyaki — Hack Club</title>
</svelte:head>

{#if isLanding}
	{@render children()}
{:else}
	<div class="tk" class:tk--scene={ownScene} bind:this={shell}>
		{#if isApp}
			{@render children()}
		{:else}
			<header class="tk-header">
				<!-- 96px tall (theme.css), so 164px wide; w is the 1x and 2x -->
				<a href="/" class="tk-logo" aria-label="Taiyaki"
					><enhanced:img src="#lib/assets/hero/logo.webp?w=328;164" sizes="164px" alt="" /></a
				>
			</header>
			<main class="tk-main">
				{@render children()}
			</main>
		{/if}
		{#if !ownScene}
			<div class="tk-ground" aria-hidden="true"></div>
		{/if}
	</div>
{/if}
