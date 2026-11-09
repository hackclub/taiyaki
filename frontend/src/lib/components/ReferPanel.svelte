<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { userStore } from '#lib/store/userCache.ts';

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

<h1 class="title">Refer your friends</h1>

<label for="referral-link">Your referral link</label>
<div class="link-row">
	<input id="referral-link" type="text" readonly value={shareUrl || '...'} />
	<button type="button" disabled={!shareUrl} onclick={copyLink}>
		{copied ? 'Copied!' : 'Copy'}
	</button>
</div>

<h2 class="referrals">Your referrals ({referrals.length})</h2>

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

<style>
	/* the link and its copy button side by side */
	.link-row {
		display: flex;
		align-items: center;
		gap: 18px;
		margin-top: 8px;
	}

	/* the theme's field rule is more specific and adds a bottom margin, which
	   would lift the field off the button's line */
	.link-row input {
		flex: 1;
		margin: 0 !important;
	}

	.link-row button {
		flex: none;
		margin: 0;
	}

	/* smaller than the usual window heading, to fit the narrow window */
	.title {
		font-size: clamp(34px, 4vw, 52px);
	}

	/* the window frame's border brown, so it doesn't look washed out */
	.referrals {
		margin-top: 40px;
		color: #e1b777;
	}
</style>
