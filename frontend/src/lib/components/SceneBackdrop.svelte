<script lang="ts">
	import type { Snippet } from 'svelte';
	import { SCENE_SIZES, loadingGround, sky } from '#lib/scene.ts';

	// The sky and the grass with the little cat on it, filling the screen.
	// Used behind the loading screen and onboarding. Anything passed in is
	// placed on the 16:9 scene, so it can be positioned in % of the art and
	// sized in cqw.
	let { children }: { children?: Snippet } = $props();
</script>

<div class="backdrop" aria-hidden={children ? undefined : 'true'}>
	<!-- the first thing on screen while /app loads, so fetched first -->
	<enhanced:img class="sky" src={sky} sizes={SCENE_SIZES} fetchpriority="high" alt="" />
	<div class="scene">
		<enhanced:img src={loadingGround} sizes={SCENE_SIZES} fetchpriority="high" alt="" />
		{@render children?.()}
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: #8ecdef;
		user-select: none;
	}

	/* the sky covers the screen; the rest is a 16:9 scene on the bottom edge,
	   laid out like the dashboard's */
	.sky {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
	}

	.scene {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 100%;
		aspect-ratio: 16 / 9;
		container-type: inline-size;
	}

	/* enhanced\:img is how <enhanced:img> is matched here; the build turns it
	   back into img */
	.scene enhanced\:img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
