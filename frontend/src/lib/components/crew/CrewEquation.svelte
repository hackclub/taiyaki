<script lang="ts">
	import { userStore } from '#lib/store/userCache.ts';
	import CrewPhoto from './CrewPhoto.svelte';
	import JapanArt from './JapanArt.svelte';
	import { list, nameOf } from './crew.ts';
	import beans from '#lib/assets/jam/doodle-beans.png?w=320;160&enhanced';
	import bear from '#lib/assets/jam/doodle-bear.png?w=234;117&enhanced';

	// The jam's "team + you = <3", for crews: you + your crew = japan. On an
	// invite, the people already in it take the crew's place and come first
	// (on their own, if there's no joining them).
	let {
		friends = null,
		alone = false,
	}: { friends?: { displayName: string | null; avatarUrl: string | null }[] | null; alone?: boolean } = $props();

	const label = $derived(
		friends
			? `${list(friends.map(nameOf))} ${alone ? '' : 'plus you '}equals Japan`
			: 'you plus your crew equals Japan',
	);
</script>

{#snippet you()}
	<span class="term">
		<CrewPhoto name={$userStore.userName} src={$userStore.avatarUrl} size="var(--tile)">
			{#snippet fallback()}<enhanced:img class="bear" src={bear} sizes="110px" alt="" />{/snippet}
		</CrewPhoto>
		<span class="caption">you</span>
	</span>
{/snippet}

<div class="equation" class:invite={!!friends} role="img" aria-label={label}>
	{#if friends}
		<span class="friends" aria-hidden="true">
			{#each friends as f, i (i)}
				<span class="term">
					<CrewPhoto name={nameOf(f)} src={f.avatarUrl} size="var(--tile)" />
					<span class="caption">{nameOf(f)}</span>
				</span>
			{/each}
		</span>
		{#if !alone}
			<span class="sym" aria-hidden="true">+</span>
			{@render you()}
		{/if}
	{:else}
		{@render you()}
		<span class="sym" aria-hidden="true">+</span>
		<span class="term" aria-hidden="true">
			<span class="crew"><enhanced:img src={beans} sizes="160px" alt="" /></span>
			<span class="caption">your crew</span>
		</span>
	{/if}
	<span class="sym" aria-hidden="true">=</span>
	<span class="term" aria-hidden="true">
		<span class="japan"><JapanArt /></span>
		<span class="caption">japan</span>
	</span>
</div>

<style>
	.equation {
		--tile: clamp(72px, 8.4vw, 116px);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(10px, 1.4vw, 20px);
	}

	.friends {
		display: flex;
		gap: clamp(8px, 1.2vw, 14px);
	}

	.term {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}

	.caption {
		max-width: calc(var(--tile) * 1.4);
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: clamp(17px, 1.6vw, 21px);
		line-height: 1.15;
		white-space: nowrap;
	}

	/* only names can be too long */
	.equation:not(.invite) .caption {
		max-width: none;
	}

	/* the + and = sit level with the pictures, not the captions under them */
	.sym {
		margin-bottom: 30px;
	}

	/* two crewmates sizing each other up, framed like a photo */
	.crew {
		display: grid;
		align-items: end;
		width: calc(var(--tile) * 1.42);
		height: var(--tile);
		overflow: hidden;
		border: 3px solid #e1b779;
		border-radius: 14px;
		background: #fff8ec;
	}

	/* enhanced\:img is how <enhanced:img> is matched here; the build turns it
	   back into img */
	.crew enhanced\:img {
		display: block;
		width: 100%;
		height: auto;
	}

	.bear {
		width: 86%;
		height: auto;
	}

	.japan {
		width: calc(var(--tile) * 1.32);
	}

	/* keeps the sun clear of the window's x when it rises */
	.equation:not(.invite) {
		margin-right: clamp(0px, 1.7vw, 24px);
	}

	/* a phone still fits it all in one row */
	@media (max-width: 560px) {
		.equation {
			--tile: 13.3vw;
			gap: 7px;
		}

		.equation.invite {
			--tile: 11vw;
		}

		.equation .sym {
			margin-bottom: 26px;
			font-size: 30px;
		}
	}
</style>
