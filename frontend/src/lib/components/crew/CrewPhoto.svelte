<script lang="ts">
	import type { Snippet } from 'svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import { letters } from './crew.ts';

	// Someone in a crew, in the jam's photo frame: a tan outline with soft
	// corners. Without a picture it shows `fallback`, or their first letter.
	let {
		name,
		src,
		size,
		fallback,
	}: { name: string; src: string | null | undefined; size: string; fallback?: Snippet } = $props();
</script>

<span class="photo" style:--size={size} aria-hidden="true">
	{#if fallback}{@render fallback()}{:else}{letters(name.trim())[0] ?? '?'}{/if}
	<Avatar {src} size="100%" loading="eager" />
</span>

<style>
	.photo {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		width: var(--size);
		aspect-ratio: 1;
		overflow: hidden;
		border: 3px solid #e1b779;
		border-radius: 14%;
		background: #e2b979;
		font: calc(var(--size) * 0.5) / 1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		text-shadow: -2px 1px 0 #b0844b;
	}

	/* the picture covers the letter; the frame is this one's, not its own */
	.photo > :global(.avatar) {
		position: absolute;
		inset: 0;
		border: 0;
		border-radius: 0;
	}
</style>
