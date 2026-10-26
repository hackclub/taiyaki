<script lang="ts">
	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href="/icon.png" type="image/png" />
	<link rel="apple-touch-icon" href="/apple-icon.png" />
	<title>Taiyaki — Hack Club</title>
</svelte:head>

{@render children()}
