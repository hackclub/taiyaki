<script lang="ts">
	import buff from '#lib/assets/jam/bg-buff.png?w=480;240&enhanced';
	import blush from '#lib/assets/jam/bg-blush.png?w=480;240&enhanced';

	// The jam's big faint doodles, one either side of whatever this is put in
	// (which has to be position: relative), where its text leaves room.
</script>

<div class="backdrop" aria-hidden="true">
	<enhanced:img class="buff" src={buff} sizes="clamp(130px, 17vw, 230px)" alt="" />
	<enhanced:img class="blush" src={blush} sizes="clamp(110px, 14vw, 200px)" alt="" />
</div>

<style>
	.backdrop {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
	}

	.backdrop enhanced\:img {
		position: absolute;
		top: 50%;
		height: auto;
		opacity: 0.14;
	}

	.backdrop .buff {
		left: 0;
		width: clamp(130px, 17vw, 230px);
		transform: translateY(-50%) rotate(-6deg);
	}

	.backdrop .blush {
		right: 0;
		width: clamp(110px, 14vw, 200px);
		transform: translateY(-50%) rotate(8deg);
	}

	/* a phone has no empty sides for them */
	@media (max-width: 760px) {
		.backdrop {
			display: none;
		}
	}
</style>
