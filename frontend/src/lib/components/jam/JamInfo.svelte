<script lang="ts">
	import { userStore } from '#lib/store/userCache.ts';
	import { JAM_THEME } from './jam-game.ts';
	// shrunk to the tiles' biggest size (124px) and twice that, as webp
	import team1 from '#lib/assets/jam/team-1.png?w=248;124&enhanced';
	import team2 from '#lib/assets/jam/team-2.png?w=248;124&enhanced';
	import team3 from '#lib/assets/jam/team-3.png?w=248;124&enhanced';
	import team4 from '#lib/assets/jam/team-4.png?w=248;124&enhanced';
	// doodles beside the steps, cut out of their white backgrounds
	import doodleCat from '#lib/assets/jam/doodle-cat.png?w=240;120&enhanced';
	import doodleBear from '#lib/assets/jam/doodle-bear.png?w=240;120&enhanced';
	import doodleThumbs from '#lib/assets/jam/doodle-thumbs.png?w=240;120&enhanced';
	import doodleShocked from '#lib/assets/jam/doodle-shocked.png?w=218;109&enhanced';
	// faint doodles behind everything, down the sides
	import bgBlush from '#lib/assets/jam/bg-blush.png?w=480;240&enhanced';
	import bgBuff from '#lib/assets/jam/bg-buff.png?w=480;240&enhanced';
	import bgComputer from '#lib/assets/jam/bg-computer.png?w=480;240&enhanced';
	// what admins see in the "you" slot instead of their own picture
	import shrek from '#lib/assets/jam/shrek.png?w=392;196&enhanced';

	// The jam window's info tab (JamWindow.svelte), the same as the "psst click
	// me" pop-up: the "team + you = <3" row, the intro line, the RSVP button,
	// "how this works" with its dotted path and doodles, and a countdown to the
	// next date. The window shows the title above the tabs, so it isn't
	// repeated here.

	// phase: where the jam is (null while it loads, which reads as before it).
	// Once it's started the RSVP button becomes "create your project", the
	// theme can be seen by hovering it, the countdown goes to the next date,
	// and the steps link to the other tabs (showTab).
	let {
		phase = null,
		showTab,
		openWindow,
	}: {
		phase?: string | null;
		showTab?: (tab: 'gallery' | 'enter') => void;
		openWindow?: (e: MouseEvent, state: App.PageState) => void;
	} = $props();

	const started = $derived(!!phase && phase !== 'before');

	// The jam's theme, revealed at kickoff (only shown once the jam's started)
	const THEME = JAM_THEME;

	// The Luma calendar of workshops, lock-in calls and activities
	const CALENDAR_URL: string | null = 'https://luma.com/calendar/cal-c6bK6lshpyB0dr5';

	// The team's four photos: top left, top right, bottom left, bottom right
	const TEAM = [team1, team2, team3, team4];

	// The dotted path between the steps: from the end of each step to the
	// start of the next, swinging across the middle column in an S. It's
	// measured from the steps themselves, so it still meets them when their
	// text wraps differently or the window changes size.
	let stepsWrap = $state<HTMLDivElement>();
	let pathSize = $state({ w: 0, h: 0 });
	let pathD = $state('');
	// each step's middle, measured with the path, for the doodles to sit beside
	let stepYs = $state<number[]>([]);

	// A doodle in the empty space across from each step: the thumbs-up cat for
	// making a game, the bear for meeting people, the thumbs-up guy for
	// shipping and voting, and the shocked face for the surprise.
	const DOODLES = [
		// sizes: their width when they're the .doodle's height; the shocked face is a bit wider
		{ src: doodleCat, cls: 'cat', sizes: 'clamp(56px, 8vw, 104px)' },
		{ src: doodleBear, cls: 'bear', sizes: 'clamp(56px, 8vw, 104px)' },
		{ src: doodleThumbs, cls: 'thumbs', sizes: 'clamp(56px, 8vw, 104px)' },
		{ src: doodleShocked, cls: 'shocked', sizes: 'clamp(64px, 9.2vw, 120px)' },
	];

	$effect(() => {
		const wrap = stepsWrap;
		if (!wrap) return;
		const draw = () => {
			const w = wrap.clientWidth;
			const h = wrap.clientHeight;
			// the middle column runs 392 to 649 of the 1075 the columns share
			const left = w * 0.365 + 10;
			const right = w * 0.604 - 10;
			const ys = [...wrap.querySelectorAll('li')].map((li) => li.offsetTop + li.offsetHeight / 2);
			if (ys.length < 2) return;
			// Steps alternate left and right, so the path does too. It's one
			// smooth line with no corners: it leaves the first step heading
			// across, passes each middle step heading down (so it bends rather
			// than doubling back), and arrives at the last step heading across.
			const xs = ys.map((_, i) => (i % 2 === 0 ? left : right));
			const last = ys.length - 1;
			const dx = right - left;
			let d = `M${xs[0]},${ys[0]}`;
			for (let i = 1; i <= last; i++) {
				const [x0, y0, x1, y1] = [xs[i - 1], ys[i - 1], xs[i], ys[i]];
				const dy = (y1 - y0) * 0.55;
				const dir = Math.sign(x1 - x0);
				const out = i === 1 ? `${x0 + dir * dx * 0.6},${y0}` : `${x0},${y0 + dy}`;
				const into = i === last ? `${x1 - dir * dx * 0.6},${y1}` : `${x1},${y1 - dy}`;
				d += ` C${out} ${into} ${x1},${y1}`;
			}
			pathSize = { w, h };
			pathD = d;
			stepYs = ys;
		};
		draw();
		const observer = new ResizeObserver(draw);
		observer.observe(wrap);
		return () => observer.disconnect();
	});

	// remembered per picture, so a new one gets a fresh try
	let failedAvatar = $state<string | null>(null);
	const avatar = $derived(
		$userStore.avatarUrl && $userStore.avatarUrl !== failedAvatar ? $userStore.avatarUrl : null
	);

	// The admins are the team, who are already in the photos on the left, so
	// they get Shrek here instead of themselves.
	const isAdmin = $derived(
		$userStore.roles.includes('admin') || $userStore.roles.includes('superadmin')
	);

	// The jam's timeline, in Eastern time (EST, UTC−5). The countdown at the
	// bottom counts to whichever of these is next, and once they've all
	// passed it says thanks instead.
	const TIMELINE = [
		{ at: Date.parse('2026-12-13T12:00:00-05:00'), label: 'kickoff call in', phase: 'before' },
		{ at: Date.parse('2026-12-18T17:00:00-05:00'), label: 'submissions close in', phase: 'submissions' },
		{ at: Date.parse('2026-12-20T09:00:00-05:00'), label: 'voting ends in', phase: 'voting' },
		{ at: Date.parse('2026-12-20T12:00:00-05:00'), label: 'closing ceremonies in', phase: 'closed' },
	];

	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(timer);
	});

	// Counts to the date that ends the jam's current phase (during the jam,
	// the project deadline). Without a phase yet, to whichever date is next.
	const countdown = $derived.by(() => {
		const next = (phase && TIMELINE.find((step) => step.phase === phase)) || TIMELINE.find((step) => step.at > now);
		const s = next && next.at > now ? Math.floor((next.at - now) / 1000) : 0;
		return {
			label: next?.label ?? '',
			done: !next || next.at <= now,
			units: [
				{ value: Math.floor(s / 86400), unit: 'days' },
				{ value: Math.floor(s / 3600) % 24, unit: 'hrs' },
				{ value: Math.floor(s / 60) % 60, unit: 'mins' },
				{ value: s % 60, unit: 'secs' },
			],
		};
	});
</script>

<div class="jam">
	<!-- faint doodles behind everything: the buff guy and the blushing face
	     either side of the intro and RSVP button, the computer by the
	     countdown -->
	<div class="backdrop" aria-hidden="true">
		<enhanced:img class="bg blush" src={bgBlush} sizes="clamp(110px, 16vw, 220px)" alt="" />
		<enhanced:img class="bg buff" src={bgBuff} sizes="clamp(130px, 20vw, 260px)" alt="" />
		<enhanced:img class="bg computer" src={bgComputer} sizes="clamp(130px, 20vw, 260px)" alt="" />
	</div>

	<!-- the team + you = <3 -->
	<div class="equation" role="img" aria-label="the Taiyaki team plus you equals love">
		<div class="team" aria-hidden="true">
			{#each TEAM as photo, i (i)}
				<span class="tile">
					<enhanced:img src={photo} sizes="clamp(52px, 8.5vw, 124px)" alt="" draggable="false" />
				</span>
			{/each}
		</div>

		<span class="sym" aria-hidden="true">+</span>

		<span class="you" aria-hidden="true">
			{#if isAdmin}
				<enhanced:img src={shrek} sizes="clamp(84px, 13vw, 196px)" alt="" draggable="false" />
			{:else if avatar}
				<img
					src={avatar}
					alt=""
					referrerpolicy="no-referrer"
					draggable="false"
					onerror={() => (failedAvatar = avatar)}
				/>
			{/if}
		</span>

		<span class="sym" aria-hidden="true">=</span>

		<span class="heart" aria-hidden="true">
			<!-- the < is a V turned on its side, as in the Figma -->
			<span class="glyphs">
				<span class="v-box"><span class="outlined v" data-text="V">V</span></span>
				<span class="outlined three" data-text="3">3</span>
			</span>
			<span class="aside awesome">dat awesome</span>
			<span class="aside woo">woo</span>
			<span class="aside yipee">yipee</span>
		</span>
	</div>

	<p class="intro">From December 13–18th, we’re making mini games to help each other get to Japan!</p>

	{#if phase === 'submissions'}
		<!-- during the jam: start a project for your game; tk-button gives this
		     link the theme's button box -->
		<a
			class="tk-button rsvp"
			href="/app?window=new-project"
			onclick={(e) => openWindow?.(e, { window: 'new-project' })}>create your project</a
		>
	{:else if !started}
		<!-- the kickoff call's Luma page, in a new tab so the window stays open -->
		<a class="tk-button rsvp" href="https://luma.com/02q1y65d" target="_blank" rel="noopener noreferrer"
			>RSVP to the Kickoff Call</a
		>
	{/if}

	<!-- How this works: four steps zigzagging down, left then right, with a
	     dotted path winding between them in the middle column -->
	<section class="how" aria-labelledby="jam-how">
		<h2 id="jam-how" class="how-title">How this works</h2>
		<div class="steps-wrap" bind:this={stepsWrap}>
			{#if pathD}
				<svg
					class="path"
					width={pathSize.w}
					height={pathSize.h}
					viewBox="0 0 {pathSize.w} {pathSize.h}"
					aria-hidden="true"
				>
					<!-- A pencil line: the stroke's edges wobble a little and its
					     graphite is grainy, with patchy spots where it's lighter -->
					<defs>
						<filter id="jam-pencil" x="-10%" y="-10%" width="120%" height="120%">
							<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="noise" />
							<feDisplacementMap
								in="SourceGraphic"
								in2="noise"
								scale="3"
								xChannelSelector="R"
								yChannelSelector="G"
								result="wobbly"
							/>
							<feComponentTransfer in="noise" result="grain">
								<feFuncA type="linear" slope="2.2" intercept="-0.35" />
							</feComponentTransfer>
							<feComposite in="wobbly" in2="grain" operator="in" />
						</filter>
					</defs>
					<g filter="url(#jam-pencil)">
						<path class="main" d={pathD} />
						<!-- a second, fainter pass just off the first, like going
						     over a pencil line twice -->
						<path class="echo" d={pathD} />
					</g>
				</svg>
			{/if}
			{#each DOODLES as doodle, i (doodle.cls)}
				{#if stepYs[i] !== undefined}
					<!-- across from step i: steps alternate sides, so the doodles do too -->
					<span
						class="doodle {doodle.cls}"
						class:right={i % 2 === 0}
						style:top="{stepYs[i]}px"
						aria-hidden="true"
					>
						<enhanced:img src={doodle.src} sizes={doodle.sizes} alt="" draggable="false" />
					</span>
				{/if}
			{/each}
			<ol class="steps">
				<li>
					{#if started}
						<!-- hover or focus it to see the theme -->
						<button type="button" class="theme tk-plain" aria-label="the theme is released (the theme is {THEME}!)"
							>the theme is released<span class="theme-tip" aria-hidden="true">the theme is {THEME}!</span></button
						>
					{:else}
						the theme is released
					{/if}
					and you spend the week making a mini game!
				</li>
				<li>
					{#if CALENDAR_URL && started}
						<a class="step-link" href={CALENDAR_URL} target="_blank" rel="noopener noreferrer"
							>join workshops, lock-in calls, and activities</a
						>
					{:else}
						join workshops, lock-in calls, and activities
					{/if}
					throughout to meet your fellow taiyaki beans
				</li>
				<li>
					{#if started && showTab}
						<button type="button" class="step-link tk-plain" onclick={() => showTab('enter')}>ship your project</button>
						to get added to the gallery, and
						<button type="button" class="step-link tk-plain" onclick={() => showTab('gallery')}
							>vote on your favourite games</button
						>
					{:else}
						ship your project to get added to the gallery, and vote on your favourite games
					{/if}
				</li>
				<li>most voted projects get a surprise… revealed at closing ceremonies</li>
			</ol>
		</div>
	</section>

	<!-- the countdown: to the kickoff call, then to the next date after it -->
	<section class="countdown" aria-labelledby="jam-countdown">
		{#if countdown.done}
			<h2 id="jam-countdown" class="countdown-label">thanks for jamming with us!</h2>
		{:else}
			<h2 id="jam-countdown" class="countdown-label">{countdown.label}</h2>
			<div class="units" role="timer">
				{#each countdown.units as { value, unit } (unit)}
					<div class="unit">
						<span class="num">{String(value).padStart(2, '0')}</span>
						<span class="unit-name">{unit}</span>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>

<style>
	/* Everything is centred, like the Figma. Sizes come from the 1204px-wide
	   design, scaled to the window. */
	.jam {
		/* isolate keeps the backdrop's z-index: -1 inside the tab, so it's
		   behind the content but still in front of the window's paper */
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}

	/* The faint doodles, placed down the tab's height so they sit beside
	   the same parts of it however tall it gets */
	.backdrop {
		position: absolute;
		inset: 0;
		z-index: -1;
		overflow: hidden;
		pointer-events: none;
	}

	.backdrop enhanced\:img {
		position: absolute;
		height: auto;
		opacity: 0.14;
	}

	.backdrop .blush {
		top: 26%;
		right: 0;
		width: clamp(110px, 16vw, 220px);
		transform: rotate(8deg);
	}

	.backdrop .buff {
		top: 24%;
		left: 0;
		width: clamp(130px, 20vw, 260px);
		transform: rotate(-6deg);
	}

	.backdrop .computer {
		bottom: 0;
		right: 0;
		width: clamp(130px, 20vw, 260px);
		transform: rotate(4deg);
	}

	/* a phone has no empty sides for them */
	@media (max-width: 640px) {
		.backdrop {
			display: none;
		}
	}

	/* The same gap between every part of the row, with a little more space
	   below it than above. */
	.equation {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(12px, 2.2vw, 32px);
		margin: clamp(8px, 1.5vw, 20px) 0 clamp(24px, 3.5vw, 44px);
	}

	/* four photos in an even 2×2, all the same size, lined up */
	.team {
		--t: clamp(52px, 8.5vw, 124px);
		display: grid;
		grid-template-columns: repeat(2, var(--t));
		gap: clamp(8px, 1.2vw, 14px);
	}

	/* Every photo, the team's and yours, gets the same frame: the platform's
	   profile-picture look (Avatar.svelte), a tan outline with soft corners. */
	.tile,
	.you {
		display: block;
		overflow: hidden;
		border: 3px solid #e1b779;
		border-radius: 14%;
		background: #e2b979;
	}

	.tile {
		width: var(--t);
		height: var(--t);
	}

	/* you, a little bigger than a team photo; empty when there's no picture */
	.you {
		width: clamp(84px, 13vw, 196px);
		aspect-ratio: 1;
	}

	/* enhanced\:img is how <enhanced:img> is matched here; the build turns it
	   back into img */
	.tile enhanced\:img,
	.you enhanced\:img,
	.you img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}

	/* +, = and the heart are white with the frame's tan outline, like the window
	   headings: a solid copy behind each, in the outline font. */
	.sym,
	.outlined {
		position: relative;
		isolation: isolate;
		font-family: var(--font-taiyaki), var(--font-judson), Georgia, serif;
		line-height: 1;
		color: #fff;
	}

	.sym {
		font-size: clamp(36px, 5.5vw, 86px);
		-webkit-text-stroke: 8px #e1b779;
		paint-order: stroke fill;
		transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* each hops up when hovered, like the heart */
	.sym:hover {
		transform: translateY(-0.1em);
	}

	.outlined::before {
		content: attr(data-text);
		position: absolute;
		inset: 0;
		z-index: -1;
		font-family: var(--font-taiyaki-outline), var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #e1b779;
		-webkit-text-stroke: 12px #e1b779;
	}

	/* The heart, with "yipee" above its left and "woo" below its right. They hang
	   outside its box so the gap before it matches the others; the right margin
	   makes room for "woo", so the row still reads as centred. */
	.heart {
		position: relative;
		margin-right: 0.1em;
		font-size: clamp(56px, 9vw, 144px);
	}

	.outlined {
		display: block;
		white-space: nowrap;
	}

	/* Lifts a little while you hover the heart. Only the drawing moves, not
	   the heart's box, so it doesn't slip out from under the pointer. */
	.glyphs {
		display: flex;
		align-items: center;
		transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.heart:hover .glyphs {
		transform: translateY(-0.1em);
	}

	/* The V, turned a quarter clockwise so it points left. The font only has
	   lowercase, so it's drawn bigger than the 3 to come out about the size
	   of the Figma's capital V. Turning doesn't change the space it takes, so
	   this box is sized to the turned V: wide and short. */
	.v-box {
		position: relative;
		width: 0.8em;
		height: 0.6em;
		margin-right: 0.02em;
	}

	/* bigger than its box, so it's pinned to the box's centre rather than
	   laid out in it (where it would be pushed down) */
	.v {
		position: absolute;
		left: 50%;
		top: 50%;
		font-size: 1.2em;
		transform: translate(-50%, -50%) rotate(89deg);
	}

	/* the 3's drawing sits high in its line, so it's nudged down to line up
	   with the V's point */
	.three {
		transform: translateY(0.06em);
	}

	/* Hidden until you hover the heart. While you do, they take turns popping
	   up and fading out, over and over: yipee (under the heart), then woo
	   (above it), then dat awesome (under it again). They're in the brand's
	   crisp taiyaki and only ever half see-through at most, so they stay a
	   soft extra next to the heart. */
	.aside {
		position: absolute;
		font: 0.3em / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #c59960;
		white-space: nowrap;
		opacity: 0;
		--peak: 0.7;
	}

	/* one cycle is three beats of 0.9s, one for each word */
	.heart:hover .aside {
		animation: cheer 2.7s ease-out infinite;
	}

	.heart:hover .woo {
		animation-delay: 0.9s;
	}

	.heart:hover .awesome {
		animation-delay: 1.8s;
	}

	@keyframes cheer {
		0% {
			opacity: 0;
			transform: translateY(0.3em) scale(0.8);
		}
		/* each word has its own third of the cycle, gone before the next comes,
		   so yipee and dat awesome can share the space under the heart */
		6% {
			opacity: var(--peak);
			transform: translateY(0) scale(1.08);
		}
		11%,
		25% {
			opacity: var(--peak);
			transform: translateY(0) scale(1);
		}
		33%,
		100% {
			opacity: 0;
			transform: translateY(-0.15em) scale(1);
		}
	}

	/* without motion they just show while you hover, and the heart stays put */
	@media (prefers-reduced-motion: reduce) {
		.heart:hover .aside {
			animation: none;
			opacity: var(--peak);
		}

		.glyphs,
		.sym {
			transition: none;
		}

		.heart:hover .glyphs,
		.sym:hover {
			transform: none;
		}
	}

	/* Each word is centred on the heart, above or below it: stretched across a
	   strip three hearts wide centred on it (so even "dat awesome", which is
	   wider than the heart, fits), then shrunk to its own width with auto
	   margins. That leaves the transform free for the animation. Only one
	   shows at a time, so dat awesome and yipee share the spot underneath. */
	.aside {
		left: -100%;
		right: -100%;
		width: max-content;
		margin-inline: auto;
	}

	.awesome,
	.yipee {
		top: 100%;
	}

	.woo {
		bottom: 100%;
	}

	.intro {
		max-width: 26em;
		margin: 0;
		font-size: clamp(22px, 2.6vw, 34px);
		line-height: 1.25;
		color: var(--ink);
	}

	/* The RSVP link, a button to look at: the same milk-bread box with a thick
	   crisp taiyaki outline as the "psst click me" tag and the "How this
	   works" heading, growing a little on hover like the tag. The theme draws
	   a box behind every .tk-button (theme.css); :global(.tk) makes these win
	   over it. */
	:global(.tk) .rsvp {
		--box-fill: #e2b979;
		--box-shadow: 0 0 0 transparent;
		margin: clamp(20px, 3vw, 36px) 0 0;
		padding: 0.55em 1.2em 0.4em;
		font: clamp(22px, 3vw, 37px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #c59960;
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* the same box as "How this works" and the countdown: square corners
	   (2px), no tilt, the same tan fill and crisp taiyaki outline */
	:global(.tk) .rsvp::before {
		border: clamp(5px, 0.8vw, 10px) solid #c59960;
		border-radius: 2px;
		transform: none;
	}

	/* grows on hover without the theme's brightening, so its tans stay the
	   same as the other boxes' */
	:global(.tk) .rsvp:hover,
	:global(.tk) .rsvp:focus-visible {
		filter: none;
		transform: scale(1.04);
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.tk) .rsvp {
			transition: none;
		}
	}

	/* ---------- how this works ----------
	   Laid out on the Figma's 1204px-wide frame: the heading and steps 1 and
	   3 in the left third, steps 2 and 4 in the right third, and the dotted
	   path in the gap between. Everything here reads left-aligned. */
	.how {
		align-self: stretch;
		margin-top: clamp(40px, 6vw, 72px);
		text-align: left;
	}

	/* The heading is a box like the "psst click me" tag and the Figma's
	   buttons: milk bread with a thick crisp taiyaki outline. It's a heading,
	   not a button, so it has no hover. */
	.how-title {
		display: inline-block;
		margin: 0 0 clamp(14px, 2vw, 22px);
		padding: 0.35em 1.1em 0.2em;
		border: clamp(5px, 0.8vw, 10px) solid #c59960;
		border-radius: 2px;
		background: #e2b979;
		font: clamp(26px, 3.7vw, 45px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #c59960;
		text-shadow: none;
	}

	.steps-wrap {
		position: relative;
	}

	/* The countdown closes the tab: a line in the brown text colour, then a
	   milk-bread box per unit with the same thick crisp taiyaki outline as
	   "How this works", its number big and its unit small under it. */
	.countdown {
		margin-top: clamp(40px, 6vw, 72px);
	}

	.countdown-label {
		margin: 0 0 clamp(10px, 1.6vw, 18px);
		font: clamp(22px, 2.6vw, 34px) / 1.2 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: var(--ink);
		text-shadow: none;
	}

	.units {
		display: flex;
		justify-content: center;
		gap: clamp(8px, 1.6vw, 20px);
	}

	.unit {
		display: flex;
		flex-direction: column;
		align-items: center;
		/* wide enough for two digits, so the boxes don't jitter as they tick */
		min-width: 2.4em;
		padding: 0.3em 0.4em 0.25em;
		border: clamp(4px, 0.6vw, 8px) solid #c59960;
		border-radius: 2px;
		background: #e2b979;
		font: clamp(30px, 4.6vw, 56px) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #c59960;
	}

	.num {
		font-variant-numeric: tabular-nums;
	}

	.unit-name {
		margin-top: 0.15em;
		font-size: 0.36em;
		/* the brown text colour: tan on tan is too faint this small */
		color: var(--ink);
	}

	.steps {
		display: grid;
		/* left step | path | right step, as wide as in the Figma */
		grid-template-columns: 392fr 257fr 426fr;
		row-gap: clamp(8px, 1.8vw, 24px);
		margin: 0;
		padding: 0;
		list-style: none;
		counter-reset: none;
	}

	.steps li {
		margin: 0;
		padding: 0;
		border: 0;
		font-size: clamp(18px, 2.3vw, 29px);
		line-height: 1.2;
		color: var(--ink);
	}

	/* odd steps on the left, even on the right, each on its own row */
	.steps li:nth-child(odd) {
		grid-column: 1;
	}

	.steps li:nth-child(even) {
		grid-column: 3;
	}

	.steps li:nth-child(1) {
		grid-row: 1;
	}

	.steps li:nth-child(2) {
		grid-row: 2;
	}

	.steps li:nth-child(3) {
		grid-row: 3;
	}

	.steps li:nth-child(4) {
		grid-row: 4;
	}

	/* Laid over all the steps, the same size as them, so the path's points
	   are in the same pixels as the steps it joins. White pencil dashes, like
	   the Figma's: uneven lengths and gaps, as if drawn by hand. */
	.path {
		position: absolute;
		inset: 0;
		overflow: visible;
		pointer-events: none;
	}

	/* The doodles sit in the empty half of a step's row, centred in that
	   column and on the step's middle, and wiggle when hovered. */
	.doodle {
		position: absolute;
		left: 18.2%;
		height: clamp(56px, 8vw, 104px);
		transform: translate(-50%, -50%);
		transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* the right column's middle: 392 + 257 + 426 / 2 of the 1075 */
	.doodle.right {
		left: 80.2%;
	}

	.doodle:hover {
		transform: translate(-50%, -50%) rotate(-6deg) scale(1.06);
	}

	.doodle enhanced\:img {
		display: block;
		width: auto;
		height: 100%;
		pointer-events: none;
	}

	.path path {
		fill: none;
		stroke: #fff;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.path .main {
		stroke-width: 4;
		stroke-dasharray: 16 11 9 12 21 10 12 13 7 11;
	}

	.path .echo {
		stroke-width: 1.6;
		opacity: 0.7;
		transform: translate(1.2px, -1px);
		stroke-dasharray: 14 13 10 10 19 12 11 14 8 10;
		stroke-dashoffset: 3;
	}

	/* "the theme is released": underlined with the path's white pencil
	   dashes (the same uneven dash pattern), showing the theme in a little
	   milk-bread box above it on hover or focus */
	/* Every underline here is the path's white pencil line, never a solid
	   one: the same uneven dashes, the same pencil filter (wobbly edges,
	   grainy graphite) and the same fainter second pass just off the first.
	   box-decoration-break keeps it under each line when the text wraps. */
	.theme,
	.step-link {
		display: inline;
		margin: 0;
		padding: 0 0 0.18em;
		border: 0;
		font: inherit;
		color: inherit;
		text-align: inherit;
		text-decoration: none;
		background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='122' height='10'%3E%3Cdefs%3E%3Cfilter id='p' x='-10%25' y='-60%25' width='120%25' height='220%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='4' result='n'/%3E%3CfeDisplacementMap in='SourceGraphic' in2='n' scale='3' xChannelSelector='R' yChannelSelector='G' result='w'/%3E%3CfeComponentTransfer in='n' result='g'%3E%3CfeFuncA type='linear' slope='2.2' intercept='-0.35'/%3E%3C/feComponentTransfer%3E%3CfeComposite in='w' in2='g' operator='in'/%3E%3C/filter%3E%3C/defs%3E%3Cg filter='url(%23p)' fill='none' stroke='%23fff' stroke-linecap='round'%3E%3Cline x1='0' y1='5' x2='122' y2='5' stroke-width='4' stroke-dasharray='16 11 9 12 21 10 12 13 7 11'/%3E%3Cline x1='1.2' y1='4' x2='123.2' y2='4' stroke-width='1.6' opacity='0.7' stroke-dasharray='14 13 10 10 19 12 11 14 8 11' stroke-dashoffset='3'/%3E%3C/g%3E%3C/svg%3E")
			repeat-x left bottom / 122px 10px;
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
		cursor: var(--cursor-hand);
	}

	.theme {
		position: relative;
		outline: none;
	}

	/* lined up with the start of the words, not centred on them, so it grows
	   to the right, into the window, instead of past its left edge; it wraps
	   rather than getting wider than the window on a phone */
	.theme-tip {
		position: absolute;
		left: 0;
		bottom: calc(100% + 8px);
		width: max-content;
		max-width: min(70vw, 420px);
		z-index: 2;
		padding: 0.3em 0.8em 0.2em;
		border: 4px solid #c59960;
		border-radius: 2px;
		background: #e2b979;
		font: 0.9em / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		white-space: normal;
		opacity: 0;
		pointer-events: none;
		transform: translateY(4px);
		transition:
			opacity 160ms ease,
			transform 160ms ease;
	}

	.theme:hover .theme-tip,
	.theme:focus-visible .theme-tip {
		opacity: 1;
		transform: translateY(0);
	}

	.theme:focus-visible {
		outline: 3px dashed var(--ink);
		outline-offset: 3px;
	}

	/* the steps that go somewhere: links in the brown text, a shade darker
	   on hover */
	.step-link:hover,
	.step-link:focus-visible {
		color: #5c4220;
	}

	/* on a phone there's no room for two columns: the steps stack */
	@media (max-width: 640px) {
		.steps {
			grid-template-columns: 1fr;
			row-gap: 14px;
		}

		.steps li:nth-child(odd),
		.steps li:nth-child(even) {
			grid-column: 1;
			grid-row: auto;
		}

		.path,
		.doodle {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.doodle {
			transition: none;
		}

		.doodle:hover {
			transform: translate(-50%, -50%);
		}
	}

	/* on a phone the row is too wide, so the heart drops under the rest */
	@media (max-width: 560px) {
		.equation {
			flex-wrap: wrap;
		}
	}
</style>
