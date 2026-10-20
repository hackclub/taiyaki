<script lang="ts">
	// Taiyaki RSVP landing — the only public page until the platform launches.
	// Ported from the Next.js site on main; see $lib/rsvp.
	import '$lib/rsvp/rsvp.css';
	import RsvpForm from '$lib/rsvp/RsvpForm.svelte';
	import { parallax } from '$lib/rsvp/parallax';
</script>

<svelte:head>
	<title>Taiyaki — Hack Club</title>
	<meta
		name="description"
		content="Gamedev for sixty hours & we'll take ya to Japan. For teens 13-18 that wanna build, break, & make."
	/>
	<link rel="icon" href="/icon.png" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-icon.png" />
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

			<RsvpForm />

			<div class="boxPsst" aria-hidden="true"></div>
			<div class="boxAge" aria-hidden="true"></div>
			<p class="psst">psst! wanna star in our reality show?</p>
			<p class="headline">gamedev for sixty hours &amp; we'll take ya to japan :D</p>
			<p class="age">for teens 13-18 that wanna build, break, &amp; make</p>
		</div>
	</section>
</main>
