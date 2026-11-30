<script lang="ts">
	// The possum on the error page. It lies on its back playing dead (and
	// peeks now and then). Poking it makes it hop up, wiggle and talk for a
	// moment before it flops back down.
	const LINES = ['awesome possum!', 'still not a page, though', 'ok. back to being dead'];

	// Legs in the air, splayed out with a little bend: base, bend, paw. Each
	// paw gets three toes fanned out past its end, away from the bend.
	const LEGS = (
		[
			[180, 130, 182, 100, 158, 88],
			[208, 126, 215, 102, 204, 80],
			[262, 128, 252, 104, 266, 82],
			[292, 138, 290, 112, 318, 100],
		] as const
	).map(([x1, y1, bx, by, x2, y2]) => {
		const len = Math.hypot(x2 - bx, y2 - by);
		const [ux, uy] = [(x2 - bx) / len, (y2 - by) / len];
		const toes = [-0.8, 0, 0.8].map((a) => ({
			x: x2 + 11 * (ux * Math.cos(a) - uy * Math.sin(a)),
			y: y2 + 11 * (ux * Math.sin(a) + uy * Math.cos(a)),
		}));
		return { d: `M${x1} ${y1}Q${bx} ${by} ${x2} ${y2}`, x: x2, y: y2, toes };
	});

	let awake = $state(false);
	let line = $state(LINES[0]);
	let pokes = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function poke() {
		line = LINES[pokes % LINES.length];
		pokes += 1;
		awake = true;
		clearTimeout(timer);
		timer = setTimeout(() => (awake = false), 2400);
	}

	$effect(() => () => clearTimeout(timer));
</script>

<div class="possum-wrap">
	<!-- a live region that's always there, so screen readers hear each line -->
	<p class="bubble" class:bubble--show={awake} aria-live="polite">
		{#if awake}{line}{/if}
	</p>

	<button type="button" class="possum" class:possum--awake={awake} onclick={poke} aria-label="Poke the possum">
		<svg viewBox="0 50 420 185" aria-hidden="true">
			<ellipse class="shadow" cx="215" cy="216" rx="150" ry="11" />

			<g class="hop">
				<!-- tail: an ink stroke under a pink one, so it has an outline -->
				<g class="tail">
					<path class="ink-line" stroke-width="17" d="M305 182C345 196 384 186 390 152C395 122 366 106 349 122C336 135 350 154 366 146" />
					<path class="pink-line" stroke-width="10" d="M305 182C345 196 384 186 390 152C395 122 366 106 349 122C336 135 350 154 366 146" />
				</g>

				<!-- legs in the air, drawn before the body so it covers their tops -->
				{#each LEGS as leg, i (i)}
					<g class="leg" style:--i={i}>
						<path class="ink-line" stroke-width="24" d={leg.d} />
						<path class="leg-fur" stroke-width="15" d={leg.d} />
						{#each leg.toes as toe, t (t)}
							<circle class="paw" cx={toe.x} cy={toe.y} r="4.5" />
						{/each}
						<circle class="paw" cx={leg.x} cy={leg.y} r="10" />
					</g>
				{/each}

				<ellipse class="body" cx="210" cy="170" rx="108" ry="52" />
				<path class="belly" d="M140 152C165 128 260 124 292 150C262 160 170 164 140 152Z" />
				<path class="tufts" d="M168 186q8-7 16 0M236 194q8-7 16 0M282 176q7-6 14 0" />

				<!-- head, in profile with the snout to the left -->
				<g class="ear">
					<ellipse cx="148" cy="120" rx="17" ry="21" transform="rotate(-20 148 120)" />
					<ellipse class="ear-inner" cx="148" cy="121" rx="9" ry="12" transform="rotate(-20 148 121)" />
				</g>
				<path class="face" d="M150 128C128 112 96 118 82 136C70 150 52 168 34 182C28 187 32 196 42 197C70 200 110 208 140 200C165 192 172 150 150 128Z" />
				<ellipse class="blush" cx="118" cy="180" rx="10" ry="5.5" />
				<path class="whiskers" d="M52 182L22 170M54 188L20 188" />
				<ellipse class="nose" cx="37" cy="189" rx="9" ry="7" />

				<g class="tongue">
					<path d="M54 196C52 212 58 222 66 220C74 218 72 206 68 197Z" />
					<line x1="62" y1="201" x2="63" y2="212" />
				</g>

				<g class="eye-x">
					<line x1="91" y1="143" x2="105" y2="157" />
					<line x1="105" y1="143" x2="91" y2="157" />
				</g>
				<g class="eye-open">
					<circle cx="98" cy="150" r="7" />
					<circle class="glint" cx="100.5" cy="147.5" r="2.2" />
				</g>
			</g>
		</svg>
	</button>
</div>

<style>
	.possum-wrap {
		--ink: #5b4630;
		--fur: #cdc8d0;
		--fur-dark: #8f8996;
		--pink: #f4a3b6;
		--pink-deep: #d97b93;
		position: relative;
		max-width: 420px;
		margin: 0 auto 8px;
		padding-top: 44px;
	}

	/* theme.css gives every button a drawn box; this one is just the drawing */
	.possum {
		--box-fill: transparent;
		--box-shadow: 0 0 0 transparent;
		display: block;
		width: 100%;
		padding: 0;
		margin: 0;
		background: none;
		filter: none;
	}

	.possum:hover {
		filter: none;
	}

	.possum svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}

	svg * {
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.shadow {
		fill: #000;
		opacity: 0.08;
	}

	.ink-line {
		stroke: var(--ink);
		fill: none;
	}

	.pink-line {
		stroke: var(--pink);
		fill: none;
	}

	.leg-fur {
		stroke: var(--fur-dark);
		fill: none;
	}

	.paw {
		fill: var(--pink);
		stroke: var(--ink);
		stroke-width: 3.5;
	}

	.body {
		fill: var(--fur);
		stroke: var(--ink);
		stroke-width: 5;
	}

	.belly {
		fill: #f1ede8;
	}

	.tufts,
	.whiskers {
		fill: none;
		stroke: var(--ink);
		stroke-width: 3;
		opacity: 0.55;
	}

	.whiskers {
		stroke-width: 2.5;
		opacity: 0.8;
	}

	.ear ellipse {
		fill: #4a4450;
		stroke: var(--ink);
		stroke-width: 5;
	}

	.ear .ear-inner {
		fill: var(--pink);
		stroke: none;
	}

	.face {
		fill: #f6f2ee;
		stroke: var(--ink);
		stroke-width: 5;
	}

	.blush {
		fill: var(--pink);
		opacity: 0.55;
	}

	.nose {
		fill: var(--pink);
		stroke: var(--ink);
		stroke-width: 4;
	}

	.tongue path {
		fill: var(--pink);
		stroke: var(--ink);
		stroke-width: 4;
	}

	.tongue line {
		stroke: var(--pink-deep);
		stroke-width: 2.5;
	}

	.eye-x line {
		stroke: var(--ink);
		stroke-width: 4.5;
	}

	.eye-open circle {
		fill: #2d2630;
	}

	.eye-open .glint {
		fill: #fff;
	}

	/* ---------- playing dead (with the odd peek) ---------- */
	.eye-open {
		opacity: 0;
	}

	.eye-x {
		animation: peek-x 7s infinite;
	}

	.possum:not(.possum--awake) .eye-open {
		animation: peek-open 7s infinite;
	}

	@keyframes peek-x {
		0%, 88%, 95%, 100% { opacity: 1; }
		89%, 94% { opacity: 0; }
	}

	@keyframes peek-open {
		0%, 88%, 95%, 100% { opacity: 0; }
		89%, 94% { opacity: 1; }
	}

	/* ---------- poked ---------- */
	.possum--awake .eye-x,
	.possum--awake .tongue {
		opacity: 0;
		animation: none;
	}

	.possum--awake .eye-open {
		opacity: 1;
	}

	.hop,
	.leg {
		transform-box: fill-box;
	}

	.hop {
		transform-origin: 50% 100%;
	}

	.leg {
		transform-origin: 50% 100%;
	}

	.possum--awake .hop {
		animation: hop 0.6s ease-out;
	}

	.possum--awake .leg {
		animation: wiggle 0.32s ease-in-out infinite alternate;
		animation-delay: calc(var(--i) * -0.08s);
	}

	@keyframes hop {
		0% { transform: translateY(0) rotate(0); }
		35% { transform: translateY(-22px) rotate(-3deg); }
		70% { transform: translateY(0) rotate(1deg); }
		85% { transform: translateY(-5px) rotate(0); }
		100% { transform: translateY(0) rotate(0); }
	}

	@keyframes wiggle {
		from { transform: rotate(-12deg); }
		to { transform: rotate(12deg); }
	}

	/* ---------- speech bubble ---------- */
	.bubble {
		position: absolute;
		top: 0;
		left: 4%;
		margin: 0;
		padding: 7px 16px 3px;
		background: var(--sky-deep);
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		color: #fff;
		font-size: 22px;
		font-style: italic;
		white-space: nowrap;
		transform: rotate(-3deg) scale(0.6);
		transform-origin: 20% 100%;
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 0.15s ease,
			transform 0.2s cubic-bezier(0.3, 1.6, 0.5, 1),
			visibility 0s linear 0.2s;
		pointer-events: none;
	}

	/* the bubble's tail, pointing down at the possum's head */
	.bubble::after {
		content: '';
		position: absolute;
		left: 26px;
		bottom: -10px;
		border: 7px solid transparent;
		border-top: 9px solid var(--sky-deep);
		border-bottom: 0;
	}

	.bubble--show {
		opacity: 1;
		visibility: visible;
		transform: rotate(-3deg) scale(1);
		transition:
			opacity 0.15s ease,
			transform 0.2s cubic-bezier(0.3, 1.6, 0.5, 1),
			visibility 0s;
	}

	@media (prefers-reduced-motion: reduce) {
		.eye-x,
		.possum:not(.possum--awake) .eye-open,
		.possum--awake .hop,
		.possum--awake .leg {
			animation: none;
		}

		.bubble {
			transition: none;
		}
	}
</style>
