<script lang="ts">
	import { day, type Tier } from './crew.ts';
	import cat from '#lib/assets/jam/doodle-cat.png?w=240;120&enhanced';

	// One mode, as a card in its own colour (set by data-mode, see
	// CrewWindow.svelte), with one, two or three peppers for how spicy it is.
	// It's a radio button, and the thumbs-up cat pops up from behind whichever
	// one is picked.
	let { tier, picked, onpick }: { tier: Tier; picked: boolean; onpick: () => void } = $props();

	const PEPPERS: Record<Tier['key'], number> = { easy: 1, medium: 2, hard: 3 };
	const closed = $derived(!tier.signupOpen);
</script>

<label class="mode" class:picked class:closed data-mode={tier.key}>
	<input type="radio" name="crew-mode" value={tier.key} checked={picked} disabled={closed} onchange={onpick} />
	<span class="cat" aria-hidden="true"><enhanced:img src={cat} sizes="96px" alt="" /></span>
	<span class="box" aria-hidden="true"></span>

	<span class="top">
		<span class="name">{tier.name}</span>
		<span class="peppers" aria-hidden="true">
			{#each { length: PEPPERS[tier.key] }, i (i)}
				<svg viewBox="0 0 34 40">
					<path class="pepper" d="M10 14 C15 9 27 10 28.5 19 C30 29 20 37 6 36.5 C13 33.5 16 29 13 24 C10.5 20 7.5 18 10 14 Z" />
					<path class="stem" d="M9.5 15 C11 9.5 21 7 27 13 M18 9.5 C17.5 6 19 4 22 3" />
				</svg>
			{/each}
		</span>
		<span class="tick" aria-hidden="true"></span>
	</span>
	<span class="goal">ship {tier.targetHours} hours by {day(tier.deadline)}</span>
	<span class="by">{closed ? 'signup has closed' : `${tier.discountHours} hours off your tickets`}</span>
</label>

<style>
	.mode {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		padding: clamp(16px, 1.8vw, 24px) clamp(18px, 2vw, 28px) clamp(12px, 1.5vw, 20px);
		font-weight: 400;
		line-height: 1.2;
		color: var(--mode-on);
		cursor: var(--cursor-hand);
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* the jam's box, a flat fill with a thick crisp outline, in this mode's
	   colour. Its own layer, so the cat can hide behind it. */
	.box {
		position: absolute;
		inset: 0;
		z-index: -1;
		border: clamp(5px, 0.6vw, 8px) solid var(--mode-edge);
		border-radius: 2px;
		background: var(--mode);
		transition: box-shadow 160ms ease;
	}

	.mode:not(.picked, .closed):hover {
		transform: translateY(-5px);
	}

	/* picked: a thick white outline, like the headings', and a bit bigger */
	.picked {
		z-index: 1;
		transform: scale(1.035);
	}

	.picked .box {
		box-shadow: 0 0 0 clamp(5px, 0.6vw, 8px) #fff;
	}

	/* the real radio, for keyboards and screen readers; .tick draws it */
	input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.mode:has(input:focus-visible) {
		outline: 3px dashed var(--ink);
		outline-offset: 12px;
	}

	.top {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.name {
		font-size: clamp(38px, 4.2vw, 58px);
		line-height: 1;
	}

	.peppers {
		display: flex;
		margin-top: -0.3em;
	}

	.peppers svg {
		width: clamp(24px, 2.5vw, 34px);
		margin-right: -5px;
		overflow: visible;
	}

	/* drawn like stickers: a white outline all round */
	.pepper {
		fill: #e0452c;
		stroke: #fff;
		stroke-width: 7;
		stroke-linejoin: round;
		paint-order: stroke;
	}

	/* red on red would hide them */
	[data-mode='hard'] .pepper {
		fill: #8f210e;
	}

	.stem {
		fill: none;
		stroke: #4c5f1d;
		stroke-width: 4;
		stroke-linecap: round;
	}

	.tick {
		position: relative;
		flex: none;
		align-self: flex-start;
		width: 30px;
		height: 30px;
		margin-left: auto;
		border: 4px solid var(--mode-edge);
		border-radius: 50%;
		background: #fff;
	}

	/* a drawn tick, a little too big for its circle */
	.picked .tick::after {
		content: '';
		position: absolute;
		left: 7px;
		bottom: 5px;
		width: 11px;
		height: 21px;
		border: solid var(--mode-deep);
		border-width: 0 6px 6px 0;
		border-radius: 3px;
		transform: rotate(42deg);
	}

	.goal {
		margin-top: 0.35em;
		font-size: clamp(22px, 2.1vw, 29px);
	}

	.by {
		font-size: clamp(18px, 1.55vw, 21px);
	}

	/* faded to the window's tan (label: to win over the mode's own colours) */
	label.mode.closed {
		--mode: #ead4a8;
		--mode-edge: #c9ab76;
		--mode-on: #6b4d26;
		cursor: default;
	}

	.closed .box {
		border-style: dashed;
	}

	.closed .peppers,
	.closed .tick {
		opacity: 0.35;
		filter: grayscale(1);
	}

	/* The cat waits behind the card, and pops its head out when it's picked. */
	.cat {
		position: absolute;
		right: 14%;
		bottom: 100%;
		z-index: -2;
		width: clamp(58px, 6vw, 84px);
		transform: translateY(105%);
		transition: transform 380ms cubic-bezier(0.34, 1.56, 0.64, 1);
		pointer-events: none;
	}

	.picked .cat {
		transform: translateY(14%);
	}

	.cat enhanced\:img {
		display: block;
		width: 100%;
		height: auto;
	}

	/* stacked, there's a card above for it to cover */
	@media (max-width: 900px) {
		.cat {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.mode,
		.cat {
			transition: none;
		}

		.mode:not(.picked, .closed):hover {
			transform: none;
		}
	}
</style>
