<script lang="ts">
	import FAQ from '#lib/components/FAQ.svelte';
	import { api } from '#lib/api/index.ts';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';

	let isAuthed = $state(false);

	const backPath = $derived.by(() => {
		const from = page.url.searchParams.get('from');
		if (from === 'app') return '/app';
		if (from === 'home') return '/';
		return isAuthed ? '/app' : '/';
	});

	onMount(() => {
		api.GET('/api/user/auth/me').then((response) => {
			if (response.data && response.data.hcaId) {
				// Signed-in users read the FAQ in the dashboard's guides window.
				// This page is for visitors coming from the landing.
				isAuthed = true;
				goto('/app?window=guides', { replace: true });
			}
		});
	});
</script>

<svelte:head>
	<title>FAQ</title>
</svelte:head>

<div class="tk-paper">
	<a href={backPath} class="tk-back">← back</a>

	<h1>FAQ</h1>

	<FAQ />
</div>
