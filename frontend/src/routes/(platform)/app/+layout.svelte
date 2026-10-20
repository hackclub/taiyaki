<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import Announcements from '$lib/components/announcements/Announcements.svelte';
	import { preloadProjects } from '$lib/store/projectCache';
	import { userStore } from '$lib/store/userCache';
	import { requireAuth } from '$lib/auth';
	import { api } from '$lib/api';
	import { env } from '$env/dynamic/public';

	let authed = $state(false);

	let { children } = $props();

	// Focused flows (onboarding, ship submission) hide the nav.
	const showNav = $derived(
		!page.url.pathname.startsWith('/app/onboarding') &&
			!/^\/app\/projects\/[^/]+\/ship(\/|$)/.test(page.url.pathname),
	);

	async function logout() {
		await api.POST('/api/user/auth/logout');
		window.location.href = '/';
	}

	onMount(async () => {
		// Check auth and onboarding in parallel
		const [authResult, onboardingRes] = await Promise.all([
			requireAuth(),
			env.PUBLIC_ENABLE_ONBOARDING === 'true' && !page.url.pathname.startsWith('/app/onboarding')
				? api.GET('/api/user/auth/onboarding-status')
				: Promise.resolve(null),
		]);

		if (!authResult) return;

		// If onboarding is disabled, redirect away from onboarding pages
		if (env.PUBLIC_ENABLE_ONBOARDING !== 'true' && page.url.pathname.startsWith('/app/onboarding')) {
			goto('/app');
			return;
		}

		// Redirect to onboarding if not completed
		if (onboardingRes && onboardingRes.data && !onboardingRes.data.onboardComplete) {
			goto('/app/onboarding');
			return;
		}

		authed = true;
		userStore.load();
		preloadProjects();
	});
</script>

{#if authed}
	{#if showNav}
		<nav>
			<ul>
				<li><a href="/app">Home</a></li>
				<li><a href="/app/projects">Projects</a></li>
				<li><a href="/app/shop">Shop</a></li>
				<li><a href="/app/refer">Refer a friend</a></li>
				<li><a href="/app/community">Community</a></li>
				<li><a href="/faq">FAQ</a></li>
			</ul>
			<p>
				Signed in as {$userStore.userName}
				{#if $userStore.currentStreak > 0}({$userStore.currentStreak}-day streak){/if}
				<button type="button" onclick={logout}>Log out</button>
			</p>
		</nav>
		<Announcements />
	{/if}
	<main>
		{@render children()}
	</main>
{/if}
