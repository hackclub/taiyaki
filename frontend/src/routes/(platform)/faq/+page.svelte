<script lang="ts">
	import FAQ from '$lib/components/FAQ.svelte';
	import { api } from '$lib/api';
	import { onMount } from 'svelte';
	import { page } from '$app/state';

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
				isAuthed = true;
			}
		});
	});
</script>

<svelte:head>
	<title>FAQ</title>
</svelte:head>

<p><a href={backPath}>Back</a></p>

<h1>FAQ</h1>

<FAQ />
