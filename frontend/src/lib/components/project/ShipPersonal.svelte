<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import { fetchShipCheck, type ShipIssue } from '#lib/shipCheck.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	let loading = $state(true);
	let reauthing = $state(false);
	let account = $state<ShipIssue[]>([]);

	let missing = $derived(new Set(account.map((i) => i.code)));
	// Address and name/birthday come over from Hack Club Auth when you sign in,
	// so those need a re-auth. ID verification is looked up live, so checking
	// again is enough.
	let needsReauth = $derived(missing.has('address') || missing.has('profile'));

	async function load() {
		loading = true;
		const check = await fetchShipCheck(projectId);
		// Nothing to fix (or we couldn't tell): straight on to submitting.
		if (!check || check.account.length === 0) {
			goto(`/app?window=ship&project=${projectId}&step=finish`);
			return;
		}
		account = check.account;
		loading = false;
	}

	$effect(() => {
		if (projectId) load();
	});

	async function handleReauth() {
		reauthing = true;
		// Come back to this step, not a bare dashboard: the ship window is page
		// state, so the address bar alone (/app) would lose it.
		const { data } = await api.POST('/api/user/auth/sync', {
			body: { redirectPath: `/app?window=ship&project=${projectId}&step=personal` },
		});
		if (data) {
			window.location.href = data.url;
			return;
		}
		reauthing = false;
	}
</script>

<div>
	<h1>A couple of things first</h1>

	{#if loading}
		<p class="tk-muted">Checking your account…</p>
	{:else}
		<p>We need these from Hack Club Auth before you can submit:</p>
		<ul class="tk-list">
			{#if missing.has('address')}
				<li>
					<span>
						<strong>Your mailing address.</strong> We use it for record-keeping and statistics, and to ship you prizes.
					</span>
					<a href="https://auth.hackclub.com/" target="_blank" rel="noopener noreferrer">add it</a>
				</li>
			{/if}
			{#if missing.has('profile')}
				<li>
					<span><strong>Your name and birthday.</strong></span>
					<a href="https://auth.hackclub.com/" target="_blank" rel="noopener noreferrer">add them</a>
				</li>
			{/if}
			{#if missing.has('idv')}
				<li>
					<span>
						<strong>ID verification.</strong> It confirms you're eligible. Taiyaki never sees your ID.
					</span>
					<a href="https://auth.hackclub.com/verifications/document" target="_blank" rel="noopener noreferrer">verify</a>
				</li>
			{/if}
		</ul>

		<p class="tk-muted">
			{needsReauth
				? "Once that's done, press re-auth to bring it over. You'll land right back here."
				: "Verification can take a little while. Once it's through, check again."}
		</p>

		<div class="tk-actions">
			<a href={`/app?window=ship&project=${projectId}&step=project`} class="tk-button tk-button--ghost">back</a>
			{#if needsReauth}
				<button type="button" class="tk-button--grass" onclick={handleReauth} disabled={reauthing}>
					{reauthing ? 'redirecting…' : 're-auth'}
				</button>
			{:else}
				<button type="button" class="tk-button--grass" onclick={load}>check again</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* same width as the ship forms, so each fix link sits by its line */
	.tk-list {
		max-width: 640px;
		margin-bottom: 0.8em;
	}
</style>
