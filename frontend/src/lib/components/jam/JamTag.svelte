<script lang="ts">
	// The "psst click me" tag in the dashboard's bottom-right corner, for
	// Taiyaki's Jam to Japan (Dec 13–21). Clicking it opens the jam window.
	let { onclick }: { onclick: () => void } = $props();
</script>

<button type="button" class="jam-tag" {onclick} aria-haspopup="dialog">psst click me</button>

<style>
	/* Bottom-right corner of the dashboard, over the grass and under any window.
	   The theme draws a box behind every button (theme.css) and makes buttons
	   position: relative for it. Here it's milk bread with a crisp taiyaki
	   outline and no shadow, like the jam pop-up. :global(.tk) makes these win
	   over the theme's button rules. */
	:global(.tk) .jam-tag {
		position: absolute;
		right: clamp(12px, 1.4vw, 28px);
		bottom: clamp(12px, 2.2vw, 24px);
		z-index: 2;
		--box-fill: #e2b979;
		--box-shadow: 0 0 0 transparent;
		margin: 0;
		padding: 8px 18px 4px;
		font: 23px / 1.2 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #c59960;
		white-space: nowrap;
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	:global(.tk) .jam-tag::before {
		border: 4px solid #c59960;
	}

	:global(.tk) .jam-tag:hover,
	:global(.tk) .jam-tag:focus-visible {
		transform: scale(1.06);
	}

	:global(.tk) .jam-tag:focus-visible {
		outline: 3px solid #fff;
		outline-offset: 3px;
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.tk) .jam-tag {
			transition: none;
		}
	}
</style>
