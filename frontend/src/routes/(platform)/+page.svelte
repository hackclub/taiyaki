<script lang="ts">
	// Landing page. The artwork and layout match taiyaki.hackclub.com (see $lib/rsvp),
	// but the email box starts the platform's Hack Club Auth sign-up.
	import '#lib/rsvp/rsvp.css';
	import { parallax } from '#lib/rsvp/parallax.ts';
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { page } from '$app/state';
	import * as env from '$app/env/public';
	import Window from '#lib/components/Window.svelte';
	import FAQ from '#lib/components/FAQ.svelte';

	let faqOpen = $state(false);

	let referralCode = $derived(page.url.searchParams.get('ref') ?? undefined);
	let utmSource = $derived(page.url.searchParams.get('utm_source') ?? undefined);

	let email = $state('');
	let showInvalidHint = $state(false);
	let isReturningUser = $state(false);
	let sending = $state(false);
	let failed = $state(false);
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
		failed = false;
		sending = true;

		// a backend that is down throws instead of returning an error
		const response = await api
			.GET('/api/user/auth/login', {
				params: {
					query: {
						email,
						referralCode,
						utm_source: utmSource
					}
				}
			})
			.catch(() => null);
		const authURL = response?.data?.url;
		if (authURL) {
			window.location = authURL as string & Location;
		} else {
			sending = false;
			failed = true;
		}
	}
</script>

<svelte:head>
	<title>Taiyaki | Hack Club</title>
	<meta
		name="description"
		content="Gamedev for sixty hours & we'll take ya to Japan. For teens 13-18 that wanna build, break, & make."
	/>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		rel="stylesheet"
		href="https://fonts.googleapis.com/css2?family=Judson:ital,wght@0,400;0,700;1,400&display=swap"
	/>
	<link rel="preload" href="/hero/sky.webp" as="image" />
	<link rel="preload" href="/hero/ground.webp" as="image" />
	<link rel="preload" href="/hero/logo.webp" as="image" />
</svelte:head>

<main>
	<section class="stage" use:parallax>
		<div
			class="frame"
			role="img"
			aria-label="Two kids on a grassy hill under a big blue sky, with the Taiyaki Hack Club logo in the clouds"
		>
			<div class="layer sky"></div>
			<img src="/hero/logo.webp" alt="" class="logo" />
			<div class="layer ground"></div>
		</div>

		<div class="frame">
			<h1 class="sr-only">Taiyaki by Hack Club</h1>

			{#if isReturningUser}
				<!-- the email box, kept as a plain box with the greeting in it -->
				<p class="rsvpInput rsvpWelcome">welcome back</p>
				<button type="button" class="rsvpButton" onclick={goToApp}>go!</button>
			{:else}
				<form onsubmit={handleSignup} novalidate>
					<label class="sr-only" for="signup-email">Email address</label>
					<input
						id="signup-email"
						type="email"
						name="email"
						autocomplete="email"
						placeholder="itsgotime@email.here"
						class="rsvpInput"
						bind:value={email}
						oninput={() => ((showInvalidHint = false), (failed = false))}
					/>
					<button type="submit" class="rsvpButton" disabled={sending}>
						{sending ? '...' : 'submit'}
					</button>
					<p class="rsvpStatus" role="status" aria-live="polite">
						{showInvalidHint
							? 'hmm, that email looks off'
							: failed
								? 'something broke, try again?'
								: ''}
					</p>
				</form>
				<!-- opens the FAQ in a window; the href still works for a new tab.
				     Only for new visitors: signed-in players have it in the app. -->
				<a
					href="/faq"
					class="faqLink"
					onclick={(e) => {
						if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
						e.preventDefault();
						faqOpen = true;
					}}>see the faq</a
				>
			{/if}

			<div class="boxPsst" aria-hidden="true"></div>
			<div class="boxAge" aria-hidden="true"></div>
			<p class="psst">psst! wanna star in our reality show?</p>
			<!-- data-text feeds the white outline drawn behind it (rsvp.css); the
			     page is drawn lowercase, so the D is kept capital on purpose -->
			<p class="headline" data-text="gamedev for sixty hours & we'll take ya to japan :D">
				gamedev for sixty hours &amp; we'll take ya to japan :<span class="keepCase">D</span>
			</p>
			<p class="age">for teens 13-18 that wanna build, break, &amp; make</p>
		</div>
	</section>
</main>

{#if faqOpen}
	<!-- display: contents gives the window the platform theme's styles (.tk)
	     without the platform's full-page background -->
	<div class="tk" style:display="contents">
		<Window label="FAQ" onclose={() => (faqOpen = false)}>
			<h1 data-text="FAQ">FAQ</h1>
			<FAQ />
		</Window>
	</div>
{/if}
