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
	// the same files rsvp.css draws as the sky and ground layers
	import skyUrl from '#lib/assets/hero/sky.avif';
	import groundUrl from '#lib/assets/hero/ground.avif';

	let faqOpen = $state(false);

	// ?ref= (or the short ?r=) is a player's referral code, or a campaign link
	// (?ref=haven, ?r=haven); the backend keeps a ref that isn't anyone's code
	// as the sign-up source. ?source= works like utm_source, as it did on the
	// RSVP site.
	let referralCode = $derived(
		page.url.searchParams.get('ref') ?? page.url.searchParams.get('r') ?? undefined
	);
	let utmSource = $derived(
		page.url.searchParams.get('utm_source') ?? page.url.searchParams.get('source') ?? undefined
	);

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

	// +page.server.ts sends signed-in people straight to /app. It can't when
	// they followed a link from another site (the session cookie is
	// SameSite=Strict, so it isn't sent), so they get "welcome back" here.
	onMount(() => {
		api
			.GET('/api/user/auth/me')
			.then((response) => {
				if (response.data?.hcaId) isReturningUser = true;
			})
			.catch(() => {});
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
		content="Gamedev for 75 hours & we'll take ya to Osaka, Japan, Jan 28 – Feb 1. For teens 13-18 that wanna build, break, & make."
	/>
	<!-- CSS backgrounds aren't found until the stylesheet is read, so start
	     them now (browsers without AVIF skip these and use the WebP). The logo
	     is an <img>, which the browser finds on its own. -->
	<link rel="preload" href={skyUrl} as="image" type="image/avif" fetchpriority="high" />
	<link rel="preload" href={groundUrl} as="image" type="image/avif" fetchpriority="high" />
</svelte:head>

<main>
	<section class="stage" use:parallax>
		<div
			class="frame frameArt"
			role="img"
			aria-label="Two kids on a grassy hill under a big blue sky, with the Taiyaki Hack Club logo in the clouds"
		>
			<div class="layer sky"></div>
			<!-- 981.6 of the 1920×1440 frame, which fits the screen by height when
			     it's wider than 4:3 and by width otherwise; portrait screens get
			     the phone layout, where it's up to 70vw wide (rsvp.css) -->
			<enhanced:img
				src="#lib/assets/hero/logo.webp?w=1407;1080;768;540"
				sizes="(min-aspect-ratio: 4/3) 68vh, (max-aspect-ratio: 1/1) 70vw, 52vw"
				fetchpriority="high"
				alt=""
				class="logo"
			/>
			<div class="layer ground"></div>
		</div>

		<div class="frame frameText">
			<h1 class="sr-only">Taiyaki by Hack Club</h1>

			<p class="when">
				<span class="whenPlace">osaka, japan</span>
				<span class="whenDates"
					><time datetime="2027-01-28">jan 28</time> – <time datetime="2027-02-01">feb 1</time></span
				>
			</p>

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
						autocapitalize="none"
						spellcheck={false}
						enterkeyhint="go"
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
			<p class="headline" data-text="gamedev for 75 hours & we'll take ya to japan :D">
				gamedev for 75 hours &amp; we'll take ya to japan :<span class="keepCase">D</span>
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
