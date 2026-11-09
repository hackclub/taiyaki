<script lang="ts">
	// Bare root layout. Every page gets its shell from (platform)/+layout.svelte.
	import '#lib/fonts.css';

	let { children } = $props();
</script>

{@render children()}
