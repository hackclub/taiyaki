<script lang="ts">
	// Bare root layout. The RSVP landing at / brings its own styles, and every
	// platform page gets the Horizons shell from (platform)/+layout.svelte.
	let { children } = $props();
</script>

{@render children()}
