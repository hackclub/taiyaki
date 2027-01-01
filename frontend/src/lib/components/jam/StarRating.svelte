<script lang="ts">
	// the :star-taiyaki: emoji, at the size it's drawn and twice that
	import starTaiyaki from '#lib/assets/jam/star-taiyaki.png?w=64;32&enhanced';

	// 1–5 taiyaki stars for one jam category: picked ones in full, the rest
	// faded. Hovering previews a rating; clicking sets it. Read-only once
	// voting has ended (or before it opens).
	let {
		label,
		value,
		disabled = false,
		onchange,
	}: {
		label: string;
		value: number | null;
		disabled?: boolean;
		onchange?: (stars: number) => void;
	} = $props();

	let hover = $state<number | null>(null);
	const shown = $derived(hover ?? value ?? 0);
</script>

<div class="rating" role="group" aria-label="{label}: {value ? `${value} of 5 stars` : 'not rated'}">
	<span class="label">{label}</span>
	<span class="stars" role="presentation" onmouseleave={() => (hover = null)}>
		{#each [1, 2, 3, 4, 5] as n (n)}
			<button
				type="button"
				class="star tk-plain"
				class:on={n <= shown}
				aria-label="{n} star{n === 1 ? '' : 's'} for {label}"
				aria-pressed={value === n}
				{disabled}
				onmouseenter={() => !disabled && (hover = n)}
				onfocus={() => !disabled && (hover = n)}
				onblur={() => (hover = null)}
				onclick={() => onchange?.(n)}
			>
				<enhanced:img src={starTaiyaki} sizes="32px" alt="" draggable="false" />
			</button>
		{/each}
	</span>
</div>

<style>
	.rating {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.label {
		font-size: 19px;
		color: var(--ink);
	}

	.stars {
		display: inline-flex;
		gap: 2px;
	}

	/* plain stars (tk-plain), not the theme's drawn button box */
	.star {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		cursor: var(--cursor-hand);
		transition: transform 140ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* enhanced\:img is how <enhanced:img> is matched here; the build turns it
	   back into img. Unpicked stars are the same taiyaki, faded. */
	.star enhanced\:img {
		display: block;
		width: 32px;
		height: 32px;
		opacity: 0.3;
		pointer-events: none;
		transition: opacity 100ms ease;
	}

	.star.on enhanced\:img {
		opacity: 1;
	}

	.star:not(:disabled):hover {
		transform: scale(1.18);
	}

	.star:disabled {
		cursor: default;
	}

	.star:focus-visible {
		outline: 3px dashed var(--ink);
		outline-offset: 1px;
	}

	@media (prefers-reduced-motion: reduce) {
		.star {
			transition: none;
		}
	}
</style>
