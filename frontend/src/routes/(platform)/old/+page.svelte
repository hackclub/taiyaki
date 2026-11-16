<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { page } from '$app/state';
	import * as env from '$app/env/public';

	let referralCode = $derived(
		page.url.searchParams.get('ref') ?? page.url.searchParams.get('r') ?? undefined
	);
	let utmSource = $derived(page.url.searchParams.get('utm_source') ?? undefined);

	let email = $state('');
	let showInvalidHint = $state(false);
	const isValidEmail = $derived(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));

	// Signed-in users skip this page entirely.
	onMount(() => {
		api.GET('/api/user/auth/me').then(async (response) => {
			if (response.data && response.data.hcaId) {
				if (env.PUBLIC_ENABLE_ONBOARDING === 'true') {
					const { data } = await api.GET('/api/user/auth/onboarding-status');
					if (data && !data.onboardComplete) {
						window.location.href = '/app/onboarding';
						return;
					}
				}
				window.location.href = '/app';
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

<div class="tk-paper">
	<h1>Taiyaki</h1>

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
		<button type="submit">Join now</button>
		{#if showInvalidHint}
			<p>Please enter a valid email</p>
		{/if}
	</form>

	<p><a href="/faq">FAQ</a></p>
</div>
