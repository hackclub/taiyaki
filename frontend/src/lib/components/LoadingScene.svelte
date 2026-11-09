<script lang="ts">
	import SceneBackdrop from './SceneBackdrop.svelte';

	const word = 'loading...';
</script>

<div role="status" aria-label="Loading">
	<SceneBackdrop>
		<p class="word" aria-hidden="true">
			{#each word as letter, i (i)}
				<span style:animation-delay="{i * 80}ms">{letter}</span>
			{/each}
		</p>
	</SceneBackdrop>
</div>

<style>
	/* just above the ears of the cat in loading-ground.webp (x 798–1027,
	   y 548–746 of 1920×1080, centred on x 913 = 47.5%) */
	.word {
		position: absolute;
		left: 47.5%;
		bottom: 52%;
		margin: 0;
		transform: translateX(-50%);
		font: 6.4cqw / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		/* a very light sky blue, most of the way to white */
		color: #c4e6fa;
		white-space: nowrap;
	}

	/* each letter hops in turn, so the word ripples */
	.word span {
		display: inline-block;
		animation: hop 1.2s ease-in-out infinite;
	}

	@keyframes hop {
		0%,
		60%,
		100% {
			transform: translateY(0);
		}
		30% {
			transform: translateY(-0.28em);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.word span {
			animation: none;
		}
	}
</style>
