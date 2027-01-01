<script lang="ts">
	import { day, type CrewMe, type Tier } from './crew.ts';
	import doodleBear from '#lib/assets/jam/doodle-bear.png?w=234;117&enhanced';
	import doodleThumbs from '#lib/assets/jam/doodle-thumbs.png?w=240;120&enhanced';
	import doodleShocked from '#lib/assets/jam/doodle-shocked.png?w=218;109&enhanced';
	import bgComputer from '#lib/assets/jam/bg-computer.png?w=480;240&enhanced';

	// "how this works", drawn like the jam's (JamInfo.svelte): steps zigzagging
	// down, left then right, joined by a dashed pencil line, with a doodle
	// across from each one. The numbers are the picked mode's.
	let { me, tier }: { me: CrewMe; tier: Tier } = $props();

	const DOODLES = [doodleBear, bgComputer, doodleThumbs];

	// The line is measured from the steps, so it still meets them when their
	// text wraps differently: it leaves the first heading across, passes each
	// middle one heading down, and arrives at the last heading across.
	let wrap = $state<HTMLDivElement>();
	let size = $state({ w: 0, h: 0 });
	let path = $state('');
	// each step's middle, for its doodle to sit beside
	let middles = $state<number[]>([]);

	$effect(() => {
		const node = wrap;
		if (!node) return;
		const draw = () => {
			const w = node.clientWidth;
			// the gap between the two columns (see .steps)
			const left = w * 0.4 + 14;
			const right = w * 0.6 - 14;
			const ys = [...node.querySelectorAll('li')].map((li) => li.offsetTop + li.offsetHeight / 2);
			const xs = ys.map((_, i) => (i % 2 === 0 ? left : right));
			const last = ys.length - 1;
			const bend = (right - left) * 0.6;
			let d = `M${xs[0]},${ys[0]}`;
			for (let i = 1; i <= last; i++) {
				const [x0, y0, x1, y1] = [xs[i - 1], ys[i - 1], xs[i], ys[i]];
				const drop = (y1 - y0) * 0.55;
				const dir = Math.sign(x1 - x0);
				const out = i === 1 ? `${x0 + dir * bend},${y0}` : `${x0},${y0 + drop}`;
				const into = i === last ? `${x1 - dir * bend},${y1}` : `${x1},${y1 - drop}`;
				d += ` C${out} ${into} ${x1},${y1}`;
			}
			size = { w, h: node.clientHeight };
			path = d;
			middles = ys;
		};
		draw();
		const observer = new ResizeObserver(draw);
		observer.observe(node);
		return () => observer.disconnect();
	});
</script>

<section class="how" aria-labelledby="crew-how">
	<h2 id="crew-how">How this works</h2>
	<div class="wrap" bind:this={wrap}>
		{#if path}
			<svg class="path" width={size.w} height={size.h} viewBox="0 0 {size.w} {size.h}" aria-hidden="true">
				<!-- a pencil line: wobbly edges and grainy graphite, gone over twice -->
				<defs>
					<filter id="crew-pencil" x="-10%" y="-10%" width="120%" height="120%">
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
				<g filter="url(#crew-pencil)">
					<path class="main" d={path} />
					<path class="echo" d={path} />
				</g>
			</svg>
		{/if}
		{#each DOODLES as doodle, i (i)}
			{#if middles[i] !== undefined}
				<span class="doodle" class:right={i % 2 === 0} style:top="{middles[i]}px" aria-hidden="true">
					<enhanced:img src={doodle} sizes="clamp(56px, 8vw, 120px)" alt="" draggable="false" />
				</span>
			{/if}
		{/each}
		<ol class="steps">
			<li><span class="pencil">pick a mode</span> and invite {me.minSize - 1} or {me.maxSize - 1} friends</li>
			<li>
				code until <span class="pencil">each of you has shipped {tier.targetHours} hours</span>, by
				{day(tier.deadline)}. <span class="zone">each date ends at midnight, New York time</span>
			</li>
			<li>
				<span class="pencil">once your hours are approved</span>, an organizer takes {tier.discountHours} hours off each of
				your tickets
			</li>
		</ol>
	</div>

	<div class="all">
		<span class="shocked" aria-hidden="true"
			><enhanced:img src={doodleShocked} sizes="110px" alt="" draggable="false" /></span
		>
		<div>
			<p class="all-head">everyone or no one!</p>
			<p>
				if one of you is short on the date, nobody gets the discount, and an organizer takes a {me.fineHours}-hour fine
				from each of you. you can only leave a crew in your first {me.leaveHours} hours
			</p>
		</div>
	</div>
</section>

<style>
	.how {
		margin-top: clamp(40px, 5vw, 64px);
	}

	/* the jam's milk-bread box with its thick crisp outline */
	.how h2 {
		display: inline-block;
		margin: 0 0 clamp(16px, 2vw, 24px);
		padding: 0.35em 1.1em 0.2em;
		border: clamp(5px, 0.8vw, 10px) solid #c59960;
		border-radius: 2px;
		background: #e2b979;
		font: clamp(26px, 3.7vw, 45px) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow: -2px 1px 0 #a5793f;
	}

	.wrap {
		position: relative;
	}

	/* left, right, left, right, with the line down the middle */
	.steps {
		display: grid;
		row-gap: clamp(20px, 3.2vw, 46px);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.steps li {
		width: 40%;
		font-size: clamp(20px, 2.3vw, 29px);
		line-height: 1.25;
	}

	.steps li:nth-child(even) {
		margin-left: 60%;
	}

	/* laid over all the steps, the same size as them */
	.path {
		position: absolute;
		inset: 0;
		overflow: visible;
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

	/* key phrases, underlined with the same white pencil dashes */
	.pencil {
		padding-bottom: 0.18em;
		background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='122' height='10'%3E%3Cdefs%3E%3Cfilter id='p' x='-10%25' y='-60%25' width='120%25' height='220%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' seed='4' result='n'/%3E%3CfeDisplacementMap in='SourceGraphic' in2='n' scale='3' xChannelSelector='R' yChannelSelector='G' result='w'/%3E%3CfeComponentTransfer in='n' result='g'%3E%3CfeFuncA type='linear' slope='2.2' intercept='-0.35'/%3E%3C/feComponentTransfer%3E%3CfeComposite in='w' in2='g' operator='in'/%3E%3C/filter%3E%3C/defs%3E%3Cg filter='url(%23p)' fill='none' stroke='%23fff' stroke-linecap='round'%3E%3Cline x1='0' y1='5' x2='122' y2='5' stroke-width='4' stroke-dasharray='16 11 9 12 21 10 12 13 7 11'/%3E%3Cline x1='1.2' y1='4' x2='123.2' y2='4' stroke-width='1.6' opacity='0.7' stroke-dasharray='14 13 10 10 19 12 11 14 8 11' stroke-dashoffset='3'/%3E%3C/g%3E%3C/svg%3E")
			repeat-x left bottom / 122px 10px;
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
	}

	.zone {
		display: block;
		margin-top: 4px;
		font-size: 0.72em;
	}

	/* across from its step, in the empty column, and wiggles when hovered */
	.doodle {
		position: absolute;
		left: 20%;
		height: clamp(56px, 8vw, 104px);
		transform: translate(-50%, -50%);
		transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.doodle.right {
		left: 80%;
	}

	.doodle:hover {
		transform: translate(-50%, -50%) rotate(-6deg) scale(1.06);
	}

	.doodle enhanced\:img {
		display: block;
		width: auto;
		max-width: none;
		height: 100%;
	}

	.all {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(14px, 2vw, 26px);
		margin-top: clamp(28px, 4vw, 48px);
	}

	.shocked {
		flex: none;
		width: clamp(76px, 9vw, 116px);
	}

	.shocked enhanced\:img {
		display: block;
		width: 100%;
		height: auto;
	}

	.all p {
		margin: 0;
		font-size: clamp(20px, 2vw, 25px);
		line-height: 1.25;
	}

	.all .all-head {
		font-size: clamp(28px, 3.4vw, 42px);
		line-height: 1.15;
	}

	/* on a phone there's no room for two columns: the steps stack */
	@media (max-width: 640px) {
		.steps {
			row-gap: 14px;
		}

		.steps li:nth-child(n) {
			width: auto;
			margin-left: 0;
		}

		.path,
		.doodle {
			display: none;
		}

		/* the words get the whole width, under the doodle and heading */
		.all {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			gap: 10px 14px;
		}

		.all > div {
			display: contents;
		}

		.all .all-head {
			font-size: 26px;
		}

		.all p + p {
			grid-column: 1 / -1;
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
</style>
