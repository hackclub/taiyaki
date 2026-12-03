<script lang="ts">
	// The crew flame: orange when everyone has coded today, a grey outline
	// while someone still hasn't.
	let { lit, size = '1em' }: { lit: boolean; size?: string } = $props();
</script>

<svg class="flame" class:lit viewBox="0 0 24 28" style:width={size} style:height={size} aria-hidden="true">
	<path
		class="outer"
		d="M12 1.5c1.2 4.3 6.8 7.6 6.8 14.2a6.8 6.8 0 0 1-13.6 0c0-3 1.4-5.2 3-7 .3 2 1.3 3.4 2.6 3.9C10 9.3 10.3 5 12 1.5Z"
	/>
	<path class="inner" d="M12 13.5c1.6 2 3.4 3.4 3.4 5.9a3.4 3.4 0 0 1-6.8 0c0-1.6.9-2.8 2-3.6.1 1 .6 1.6 1.1 1.8-.2-1.3-.1-2.7.3-4.1Z" />
</svg>

<style>
	.flame {
		flex: none;
		display: inline-block;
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
</style>
