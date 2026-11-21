<script lang="ts">
	// Someone's Slack profile picture (served by Cachet, see the backend's
	// user/avatar.ts). Draws nothing when there's no picture or it fails to
	// load, so it can sit next to a name without leaving a hole.
	let {
		src,
		size = '40px',
		alt = '',
		loading = 'lazy',
	}: {
		src: string | null | undefined;
		/** any CSS length; the picture is square */
		size?: string;
		alt?: string;
		/** eager where it's in view straight away, so it doesn't pop in */
		loading?: 'lazy' | 'eager';
	} = $props();

	// remembered per picture, so a new src gets a fresh try
	let failedSrc = $state<string | null>(null);
	const show = $derived(!!src && src !== failedSrc);
</script>

{#if show}
	<img
		class="avatar"
		{src}
		{alt}
		style:--size={size}
		{loading}
		decoding="async"
		referrerpolicy="no-referrer"
		onerror={() => (failedSrc = src ?? null)}
	/>
{/if}

<style>
	/* the drawn boxes' soft, slightly uneven corners, in the frame's tan */
	.avatar {
		display: block;
		flex: none;
		width: var(--size);
		height: var(--size);
		object-fit: cover;
		border: 3px solid #e1b779;
		border-radius: 30% 26% 28% 32% / 28% 32% 26% 30%;
		background: #fff8ec;
	}
</style>
