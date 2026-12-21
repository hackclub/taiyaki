<script lang="ts">
	// The crew flame: orange when everyone has coded today, a grey outline
	// while someone still hasn't. With `face` it's the crew window's big one,
	// beaming when it's lit and asleep when it isn't.
	let { lit, size = '1em', face = false }: { lit: boolean; size?: string; face?: boolean } = $props();
</script>

<svg class="flame" class:lit class:face viewBox="0 0 24 28" style:width={size} aria-hidden="true">
	<path
		class="outer"
		d="M12 1.5c1.2 4.3 6.8 7.6 6.8 14.2a6.8 6.8 0 0 1-13.6 0c0-3 1.4-5.2 3-7 .3 2 1.3 3.4 2.6 3.9C10 9.3 10.3 5 12 1.5Z"
	/>
	{#if face}
		<g class="look">
			{#if lit}
				<path d="M9.3 15.1v.9M14.7 15.1v.9M10.5 17.7q1.5 1.7 3 0" />
			{:else}
				<path d="M8.4 15.5q.9.9 1.8 0M13.8 15.5q.9.9 1.8 0M11.4 18h1.2" />
			{/if}
		</g>
	{:else}
		<path
			class="inner"
			d="M12 13.5c1.6 2 3.4 3.4 3.4 5.9a3.4 3.4 0 0 1-6.8 0c0-1.6.9-2.8 2-3.6.1 1 .6 1.6 1.1 1.8-.2-1.3-.1-2.7.3-4.1Z"
		/>
	{/if}
</svg>

<style>
	.flame {
		flex: none;
		display: inline-block;
		aspect-ratio: 24 / 28;
		vertical-align: -0.12em;
	}

	.outer {
		fill: none;
		stroke: #b7a58f;
		stroke-width: 2;
		stroke-linejoin: round;
	}

	.inner {
		fill: none;
	}

	.lit .outer {
		fill: #ff8a3d;
		stroke: #d9531e;
	}

	.lit .inner {
		fill: #ffd25e;
	}

	/* the big one: thinner lines for its size, and solid so its face reads */
	.face .outer {
		fill: #f8ecd6;
		stroke: #a5885e;
		stroke-width: 1.2;
	}

	.face.lit .outer {
		fill: #ff9a48;
		stroke: #c9481a;
	}

	.look path {
		fill: none;
		stroke: #5c4220;
		stroke-width: 1.1;
		stroke-linecap: round;
	}

	.face.lit {
		transform-origin: 50% 100%;
		animation: flicker 1.8s ease-in-out infinite;
	}

	@keyframes flicker {
		0%,
		100% {
			transform: none;
		}
		30% {
			transform: scale(0.97, 1.05) rotate(-1.5deg);
		}
		65% {
			transform: scale(1.03, 0.97) rotate(1.5deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.face.lit {
			animation: none;
		}
	}
</style>
