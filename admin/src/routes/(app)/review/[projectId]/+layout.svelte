<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();
</script>

<!--
	SvelteKit reuses the page component when only the route params change, so
	Skip / Previous / Next (goto review/<other id>) would keep the previous
	project's onMount-loaded submission, claim and verdict target on screen.
	Keying on the project id remounts the page for every project: the old
	instance's onDestroy releases its claim and stops its heartbeat, and the
	new one loads from scratch.
-->
{#key page.params.projectId}
	{@render children()}
{/key}
