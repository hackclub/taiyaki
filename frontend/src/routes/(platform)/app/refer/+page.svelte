<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import type { components } from '$lib/api';
	import { userStore } from '$lib/store/userCache';

	type ReferralUser = components['schemas']['ReferralUserResponse'];

	let referralCode = $derived($userStore.referralCode);
	let referrals = $state<ReferralUser[]>([]);
	let loading = $state(true);
	let copied = $state(false);

	let shareUrl = $derived(referralCode ? `${window.location.origin}/?ref=${referralCode}` : '');

	onMount(async () => {
		const [, referralsRes] = await Promise.all([
			userStore.load(),
			api.GET('/api/user/auth/referrals'),
		]);

		if (referralsRes.data?.referrals) {
			referrals = referralsRes.data.referrals;
		}

		loading = false;
	});

	function copyLink() {
		navigator.clipboard.writeText(shareUrl);
		copied = true;
		setTimeout(() => copied = false, 2000);
	}
</script>

<a href="/app">Back</a>

<h1>Refer your friends</h1>

<label>
	Your referral link
	<input type="text" readonly value={shareUrl || '...'} />
</label>
<button type="button" disabled={!shareUrl} onclick={copyLink}>
	{copied ? 'Copied!' : 'Copy'}
</button>

<h2>Your referrals ({referrals.length})</h2>

{#if loading}
	<p>Loading…</p>
{:else if referrals.length === 0}
	<p>No referrals yet.</p>
{:else}
	<ul>
		{#each referrals as referral, i (i)}
			<li>
				{referral.displayName ?? 'Unknown'} — {referral.onboardComplete ? 'Onboarded' : 'Pending'}
			</li>
		{/each}
	</ul>
{/if}
