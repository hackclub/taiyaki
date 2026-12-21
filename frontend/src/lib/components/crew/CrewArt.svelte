<script lang="ts">
	// The crew tile's picture: a little school of taiyaki swimming across the
	// sky over the grass, one fish per crew place. Fish for people who aren't
	// in the crew yet are drawn as dashed outlines.
	let { filled = 3 }: { filled?: number } = $props();

	const uid = $props.id();

	// back to front: where each fish swims, and how big it is
	const FISH = [
		{ x: 46, y: 18, s: 0.62 },
		{ x: 6, y: 40, s: 0.7 },
		{ x: 34, y: 62, s: 0.82 },
	];
</script>

<svg viewBox="0 0 120 120" aria-hidden="true">
	<defs>
		<linearGradient id="{uid}-sky" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#8ecdef" />
			<stop offset="1" stop-color="#d9f0fb" />
		</linearGradient>
		<!-- One taiyaki, facing right, in a 100×60 box. Copies made with <use>
		     can't be reached by selectors, so the details read custom
		     properties, which do pass down to them. -->
		<g id="{uid}-fish">
			<path
				d="M30 30 L11 13 C16 23 16 37 11 47 Z M30 30 C34 12 70 7 89 24 C93 28 93 32 89 36 C70 53 34 48 30 30 Z"
			/>
			<path
				style="fill: none; stroke-width: 2.6; opacity: var(--detail, 1)"
				d="M52 16 Q58 6 67 13 M70 18 Q63 30 70 42 M46 24 q5 6 0 12 M57 22 q5 8 0 16"
			/>
			<circle style="fill: #5b4630; stroke: none; opacity: var(--detail, 1)" cx="80" cy="26" r="3.2" />
		</g>
	</defs>

	<rect width="120" height="120" fill="url(#{uid}-sky)" />
	<path class="cloud" d="M78 16 a7 7 0 0 1 13 -3 a6 6 0 0 1 10 5 a5 5 0 0 1 -1 10 h-21 a6 6 0 0 1 -1 -12 Z" />
	<path class="hill" d="M0 102 Q30 90 62 96 T120 94 V120 H0 Z" />

	{#each FISH as f, i (i)}
		<use
			href="#{uid}-fish"
			class="fish"
			class:empty={i >= filled}
			transform="translate({f.x} {f.y}) scale({f.s})"
		/>
	{/each}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}

	.cloud {
		fill: #fff;
		opacity: 0.9;
	}

	.hill {
		fill: #a6d668;
	}

	.fish {
		fill: #f2bb6b;
		stroke: #b07a3a;
		stroke-width: 3.4;
		stroke-linejoin: round;
		stroke-linecap: round;
	}

	/* a place nobody has taken yet */
	.fish.empty {
		--detail: 0;
		fill: rgb(255 255 255 / 0.35);
		stroke: #fff;
		stroke-dasharray: 6 5;
	}
</style>
