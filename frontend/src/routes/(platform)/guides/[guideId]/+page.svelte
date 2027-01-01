<script lang="ts">
	import { page } from '$app/state';
	import GuideView from '#lib/components/GuideView.svelte';

	let guideId = $derived(Number(page.params.guideId));
	const backPath = $derived(page.url.searchParams.get('from') === 'app' ? '/app?window=guides' : '/guides');
</script>

<svelte:head>
	<title>Guide</title>
</svelte:head>

<div class="tk-paper">
	<a href={backPath} class="tk-back">← back</a>
	{#if Number.isFinite(guideId) && guideId > 0}
		{#key guideId}
			<GuideView {guideId} />
		{/key}
	{:else}
		<p>couldn't find that guide.</p>
		<p><a href="/guides">see all guides</a></p>
	{/if}
</div>
