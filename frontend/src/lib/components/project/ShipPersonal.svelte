<script lang="ts">
	import { goto } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import { fetchShipCheck, type ShipIssue } from '#lib/shipCheck.ts';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();

	const HCA_URL = 'https://auth.hackclub.com/';
	const IDV_URL = 'https://auth.hackclub.com/verifications/document';

	let loading = $state(true);
	let reauthing = $state(false);
	let account = $state<ShipIssue[]>([]);
	// back from a re-auth and Hack Club Auth still didn't have it
	let stillMissing = $state(false);

	let missing = $derived(new Set(account.map((i) => i.code)));
	// Address and name/birthday come over from Hack Club Auth when you sign in,
	// so those need a re-auth. ID verification is looked up live, so checking
	// again is enough.
	let needsReauth = $derived(missing.has('address') || missing.has('profile'));
	let plural = $derived(account.length > 1);

	// Marks a re-auth in progress, so the step can tell "came back and nothing
	// changed" apart from a first visit. Per tab, and it's only a hint, so
	// storage being blocked just means no note.
	const reauthKey = () => `taiyaki:reauth:${projectId}`;

	function takeReauthMark(): boolean {
		try {
			const mark = sessionStorage.getItem(reauthKey());
			sessionStorage.removeItem(reauthKey());
			return mark !== null;
		} catch {
			return false;
		}
	}

	async function load() {
		loading = true;
		const cameBack = takeReauthMark();
		const check = await fetchShipCheck(projectId);
		// Nothing to fix (or we couldn't tell): straight on to submitting.
		if (!check || check.account.length === 0) {
			goto(`/app?window=ship&project=${projectId}&step=finish`);
			return;
		}
		account = check.account;
		stillMissing = cameBack && needsReauth;
		loading = false;
	}

	$effect(() => {
		if (projectId) load();
	});

	async function handleReauth() {
		reauthing = true;
		// Come back to this step, not a bare dashboard: the ship window is page
		// state, so the address bar alone (/app) would lose it. forShipping asks
		// Hack Club Auth for the address and birthday, which sign-in leaves out.
		const { data } = await api.POST('/api/user/auth/sync', {
			body: { redirectPath: `/app?window=ship&project=${projectId}&step=personal`, forShipping: true },
		});
		if (data) {
			try {
				sessionStorage.setItem(reauthKey(), '1');
			} catch {}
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
		<p>We need {plural ? 'these' : 'this'} from Hack Club Auth before you can submit:</p>
		<ul class="tk-list">
			{#if missing.has('address')}
				<li>
					<span>
						<strong>Your mailing address.</strong> We use it for record-keeping and statistics, and to ship you prizes.
					</span>
				</li>
			{/if}
			{#if missing.has('profile')}
				<li><strong>Your name and birthday.</strong></li>
			{/if}
			{#if missing.has('idv')}
				<li>
					<span><strong>ID verification.</strong> It confirms you're eligible. Taiyaki never sees your ID.</span>
				</li>
			{/if}
		</ul>

		{#if stillMissing}
			<p class="tk-error" role="status">
				We just checked and Hack Club Auth still doesn't have {plural ? 'these' : 'this'}. Make sure
				{plural ? "they're" : "it's"} saved there (your address has to be your primary one).
			</p>
		{/if}

		<!-- One link for everything: it all lives on Hack Club Auth. ID on its
		     own goes straight to the verification page. -->
		{#if needsReauth}
			<p>
				Add {plural ? 'them' : 'it'} on
				<a href={HCA_URL} target="_blank" rel="noopener noreferrer">Hack Club Auth</a>, then press re-auth to
				bring {plural ? 'them' : 'it'} over. You'll land right back here.
			</p>
		{:else}
			<p>
				<a href={IDV_URL} target="_blank" rel="noopener noreferrer">Verify your ID on Hack Club Auth</a>. It can
				take a little while; once it's through, check again.
			</p>
		{/if}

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
	/* full width, so each reason stays on one line where there's room */
	.tk-list {
		margin-bottom: 0.8em;
	}
</style>
