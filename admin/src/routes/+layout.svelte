<script lang="ts">
	import './layout.css';
	import '#lib/themeStore.ts';
	import Toaster from '#lib/components/Toaster.svelte';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href="/icon.png" type="image/png" />
	<title>Taiyaki Admin | Hack Club</title>
</svelte:head>

{@render children()}
<Toaster />
