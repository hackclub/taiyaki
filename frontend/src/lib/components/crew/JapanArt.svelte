<script lang="ts">
	// Mount Fuji with a red sun: what a crew adds up to. The mountain hops and
	// the sun rises when you hover it, and "yipee", "woo" and "see you there"
	// take turns popping up around it, like the jam's heart. `cheer` is for a
	// crew that made it: always sunny and cheering, with "see you in Japan!"
	// under it for good.
	let { cheer = false }: { cheer?: boolean } = $props();
</script>

<span class="japan" class:cheer aria-hidden="true">
	<svg viewBox="0 0 200 150">
		<circle class="sun" cx="140" cy="56" r="33" />
		<path class="mountain" d="M12 139 C46 122 70 82 84 47 C88 37 95 40 101 38 C108 36 115 38 119 48 C133 84 156 122 189 138 C150 144 60 145 12 139 Z" />
		<path class="snow" d="M84 47 C88 37 95 40 101 38 C108 36 115 38 119 48 C123 58 128 68 133 78 C127 88 123 77 118 80 C112 84 111 96 104 94 C97 92 98 80 91 80 C84 80 80 92 70 78 C76 68 80 57 84 47 Z" />
	</svg>
	<span class="word yipee">yipee</span>
	<span class="word woo">woo</span>
	<span class="word there">{cheer ? 'see you in Japan!' : 'see you there'}</span>
</span>

<style>
	.japan {
		position: relative;
		display: block;
		width: 100%;
	}

	svg {
		display: block;
		width: 100%;
		overflow: visible;
	}

	/* the platform's tan outline round everything, like the jam's frames */
	path,
	circle {
		stroke: #c59960;
		stroke-width: 6;
		stroke-linejoin: round;
		stroke-linecap: round;
		transition: transform 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.sun {
		fill: #d2412a;
		stroke: #96230f;
	}

	.mountain {
		fill: #e2b979;
	}

	.snow {
		fill: #fff;
	}

	.japan:hover .sun,
	.cheer .sun {
		transform: translate(6px, -14px);
	}

	.japan:hover path {
		transform: translateY(-4px);
	}

	.word {
		position: absolute;
		left: -50%;
		right: -50%;
		width: max-content;
		margin-inline: auto;
		font-size: clamp(18px, 1.9vw, 26px);
		line-height: 1;
		color: var(--ink);
		white-space: nowrap;
		opacity: 0;
	}

	.yipee,
	.there {
		top: calc(100% + 2px);
	}

	.woo,
	.cheer .yipee {
		top: auto;
		bottom: calc(100% + 2px);
	}

	.japan:hover .word,
	.cheer .word {
		animation: cheer 2.7s ease-out infinite;
	}

	.japan:hover .woo,
	.cheer .woo {
		animation-delay: 0.9s;
	}

	.japan:hover .there {
		animation-delay: 1.8s;
	}

	.cheer .there,
	.cheer:hover .there {
		opacity: 1;
		animation: none;
	}

	/* each word has its own third of the cycle, gone before the next comes */
	@keyframes cheer {
		0% {
			opacity: 0;
			transform: translateY(0.3em) scale(0.8);
		}
		6% {
			opacity: 1;
			transform: translateY(0) scale(1.08);
		}
		11%,
		25% {
			opacity: 1;
			transform: none;
		}
		33%,
		100% {
			opacity: 0;
			transform: translateY(-0.15em);
		}
	}

	/* without motion the picture keeps still, and one word shows at a time */
	@media (prefers-reduced-motion: reduce) {
		path,
		circle {
			transition: none;
		}

		.japan:hover path,
		.japan:hover .sun {
			transform: none;
		}

		.japan:hover .word,
		.cheer .word {
			animation: none;
		}

		.japan:hover .there {
			opacity: 1;
		}
	}
</style>
