<script lang="ts">
	// Heading text whose letters each hop up when you hover them, with a thick
	// outline, like the jam's title. The heading around it needs the text as
	// its aria-label, and position: relative with isolation: isolate, which
	// keep the outlines behind every letter but in front of the page.
	let { text }: { text: string } = $props();
</script>

{#each text.split(' ') as word, w (w)}
	{#if w > 0}{' '}{/if}<span class="word" class:long={word.length > 14} aria-hidden="true"
		>{#each word as letter, l (l)}<span class="letter" data-text={letter}>{letter}</span>{/each}</span
	>
{/each}

<style>
	/* words stay whole, so the text only wraps between them, unless a crew's
	   name is one word too long for a line */
	.word:not(.long) {
		white-space: nowrap;
	}

	.letter {
		position: relative;
		display: inline-block;
		transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.letter::before {
		content: attr(data-text);
		position: absolute;
		inset: 0;
		z-index: -1;
		font-family: var(--font-taiyaki-outline), var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		-webkit-text-stroke: 12px #fff;
		pointer-events: none;
	}

	.letter:hover {
		transform: translateY(-0.14em);
	}

	@media (prefers-reduced-motion: reduce) {
		.letter {
			transition: none;
		}

		.letter:hover {
			transform: none;
		}
	}
</style>
