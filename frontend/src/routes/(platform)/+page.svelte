<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import { page } from '$app/state';
	import { env } from '$env/dynamic/public';

	let referralCode = $derived(page.url.searchParams.get('ref') ?? undefined);
	let utmSource = $derived(page.url.searchParams.get('utm_source') ?? undefined);

	let email = $state('');
	let showInvalidHint = $state(false);
	let isReturningUser = $state(false);
	const isValidEmail = $derived(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

	async function goToApp() {
		if (env.PUBLIC_ENABLE_ONBOARDING === 'true') {
			const { data } = await api.GET('/api/user/auth/onboarding-status');
			if (data && !data.onboardComplete) {
				window.location.href = '/app/onboarding';
				return;
			}
		}
		window.location.href = '/app';
	}

	onMount(() => {
		api.GET('/api/user/auth/me').then((response) => {
			if (response.data && response.data.hcaId) {
				isReturningUser = true;
			}
		});
	});

	async function handleSignup(e: SubmitEvent) {
		e.preventDefault();
		if (!isValidEmail) {
			showInvalidHint = true;
			return;
		}
		showInvalidHint = false;

		const response = await api.GET('/api/user/auth/login', {
			params: {
				query: {
					email,
					referralCode,
					utm_source: utmSource
				}
			}
		});
		const authURL = response.data?.url;
		if (authURL) {
			window.location = authURL as string & Location;
		}
	}
</script>

<svelte:head>
	<title>Taiyaki | Hack Club</title>
</svelte:head>

<h1>Taiyaki</h1>
<p>
	Osaka, Japan ·
	<time datetime="2027-01-28">January 28</time> – <time datetime="2027-02-01">February 1, 2027</time>
</p>

{#if isReturningUser}
	<button type="button" onclick={goToApp}>Go to app</button>
{:else}
	<form onsubmit={handleSignup} novalidate>
		<label for="signup-email">Email</label>
		<input
			id="signup-email"
			type="email"
			name="email"
			autocomplete="email"
			bind:value={email}
			oninput={() => (showInvalidHint = false)}
		/>
		<button type="submit">Sign up</button>
		{#if showInvalidHint}
			<p>Please enter a valid email</p>
		{/if}
	</form>
{/if}

<p><a href="/faq">FAQ</a></p>
