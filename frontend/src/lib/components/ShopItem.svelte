<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';

	type ShopItem = components['schemas']['ShopItemResponse'];
	type ShippingAddress = components['schemas']['ShippingAddressResponse'];

	// Shown in a dashboard window; the old /app/shop/[itemId] address redirects there.
	let { itemId }: { itemId: number } = $props();

	const MAX_QUANTITY = 50;
	const ORDER_NOTES_MAX = 1000;

	let item = $state<ShopItem | null>(null);
	let balance = $state<number | null>(null);
	// Defaults to open so a failed access lookup never hides the buy button
	// client-side; the backend rejects the purchase anyway when closed.
	let shopOpen = $state(true);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selectedVariantId = $state<number | null>(null);
	let quantity = $state(1);

	let confirming = $state(false);
	let purchasing = $state(false);
	let purchaseError = $state<string | null>(null);
	let purchaseSuccess = $state(false);
	let orderNotes = $state('');

	let address = $state<ShippingAddress | null>(null);
	let loadingAddress = $state(true);
	let addressError = $state(false);
	let refreshing = $state(false);

	const selectedVariant = $derived(
		item?.variants.find((v) => v.variantId === selectedVariantId) ?? null
	);
	const unitCost = $derived(selectedVariant?.cost ?? item?.cost ?? 0);
	const allowsQuantity = $derived(!item?.maxPerUser);
	const orderQuantity = $derived(allowsQuantity ? quantity : 1);
	const validQuantity = $derived(
		Number.isInteger(orderQuantity) && orderQuantity >= 1 && orderQuantity <= MAX_QUANTITY
	);
	const totalCost = $derived(unitCost * orderQuantity);
	const needsVariant = $derived((item?.variants.length ?? 0) > 0);
	const canAfford = $derived(
		item?.enableDebt || (balance !== null && balance >= totalCost)
	);
	const purchaseDisabled = $derived(
		!item ||
			!item.isActive ||
			!shopOpen ||
			purchasing ||
			purchaseSuccess ||
			!validQuantity ||
			!canAfford ||
			(needsVariant && selectedVariantId == null)
	);
	const purchaseLabel = $derived.by(() => {
		if (purchaseSuccess) return 'Purchased!';
		if (item && !item.isActive) return 'Unavailable';
		if (!shopOpen) return 'Shop closed';
		if (needsVariant && selectedVariantId == null) return 'Select a variant';
		if (!validQuantity) return `Quantity must be 1–${MAX_QUANTITY}`;
		if (!canAfford) return 'Insufficient balance';
		return `Purchase (${totalCost}h)`;
	});

	const balanceAfter = $derived(
		balance === null ? null : Math.round((balance - totalCost) * 10) / 10
	);
	const recipient = $derived(
		address ? [address.firstName, address.lastName].filter(Boolean).join(' ') : ''
	);
	const confirmDisabled = $derived(purchasing || loadingAddress || !address);

	onMount(async () => {
		try {
			const [itemRes, balanceRes, accessRes] = await Promise.all([
				api.GET('/api/shop/items/{id}', {
					params: { path: { id: itemId } }
				}),
				api.GET('/api/shop/auth/balance'),
				api.GET('/api/shop/auth/access')
			]);

			if (!accessRes.error && accessRes.data) {
				shopOpen = accessRes.data.open;
			}

			if (itemRes.error) {
				error = 'Failed to load item';
			} else {
				item = itemRes.data ?? null;
				if (item?.variants?.length) {
					selectedVariantId = item.variants[0].variantId;
				}
			}

			if (!balanceRes.error) {
				balance = balanceRes.data?.balance ?? null;
			}
		} catch {
			error = 'Failed to load item';
		} finally {
			loading = false;
		}
	});

	async function openConfirm() {
		if (!item || purchaseDisabled) return;
		purchaseError = null;
		orderNotes = '';
		confirming = true;

		loadingAddress = true;
		addressError = false;
		const { data, error: apiError } = await api.GET('/api/shop/auth/shipping-address');
		if (apiError) {
			addressError = true;
		} else {
			address = data?.address ?? null;
		}
		loadingAddress = false;
	}

	// HCA tokens aren't stored, so the address only refreshes through a new login.
	async function refreshFromHackClub() {
		refreshing = true;
		const { data } = await api.POST('/api/user/auth/sync', {
			// come back to this item's window, not the bare dashboard
			body: { redirectPath: `/app?window=shop-item&item=${itemId}` },
		});
		if (data) {
			window.location.href = data.url;
			return;
		}
		refreshing = false;
	}

	async function handlePurchase() {
		if (!item || purchaseDisabled || confirmDisabled) return;
		purchasing = true;
		purchaseError = null;
		try {
			const { data, error, response } = await api.POST('/api/shop/auth/purchase', {
				body: {
					itemId: item.itemId,
					variantId: needsVariant ? (selectedVariantId ?? undefined) : undefined,
					quantity: allowsQuantity ? quantity : undefined,
					orderNotes: orderNotes.trim() || undefined
				}
			});

			if (data) {
				if (typeof data.newBalance?.balance === 'number') {
					balance = data.newBalance.balance;
				}
				purchaseSuccess = true;
				confirming = false;
				return;
			}

			// openapi-fetch already parsed the error body into `error` (reading
			// `response.json()` again throws), and HTTP/2 leaves statusText empty.
			const errBody = error as
				| { error?: string | string[]; message?: string | string[] }
				| undefined;
			const raw = errBody?.error ?? errBody?.message;
			const parsed = Array.isArray(raw) ? raw.join(', ') : raw;
			purchaseError = parsed || response.statusText || 'Purchase failed.';
		} catch {
			purchaseError = 'Purchase failed. Please try again.';
		} finally {
			purchasing = false;
		}
	}

	function backToShop(e: MouseEvent) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', { window: 'shop' });
	}
</script>

<div>
	<a href="/app?window=shop" class="tk-button tk-button--ghost" onclick={backToShop}>back to shop</a>

	<h1>{item ? item.name : 'Shop item'}</h1>

	{#if loading}
		<p>Loading…</p>
	{:else if error}
		<p>{error}</p>
	{:else if item}
		{#if item.imageUrl}
			<img src={item.imageUrl} alt={item.name} />
		{/if}

		{#if item.description}
			<p>{item.description}</p>
		{/if}

		<dl>
			<dt>Cost</dt>
			<dd>{item.cost}h</dd>
			{#if item.regions.length > 0}
				<dt>Regions</dt>
				<dd>{item.regions.join(', ')}</dd>
			{/if}
			<dt>Your balance</dt>
			<dd>{balance !== null ? `${balance} hours` : '...'}</dd>
		</dl>

		{#if confirming}
			<h2>Confirm order</h2>
			<p>
				{item.name}{selectedVariant ? ` (${selectedVariant.name})` : ''}{orderQuantity > 1 ? ` × ${orderQuantity}` : ''}
			</p>
			<dl>
				<dt>Total</dt>
				<dd>{totalCost}h</dd>
				{#if balanceAfter !== null}
					<dt>Balance after</dt>
					<dd>{balanceAfter}h</dd>
				{/if}
			</dl>

			<h3>Shipping to</h3>
			{#if loadingAddress}
				<p>Loading address...</p>
			{:else if addressError}
				<p>Couldn't load your address. Cancel and try again.</p>
			{:else if address}
				<p>
					{recipient}<br />
					{address.line1}<br />
					{#if address.line2}{address.line2}<br />{/if}
					{address.city}, {address.state} {address.postalCode}<br />
					{address.country}
				</p>
				{#if address.nameSource === 'account'}
					<p>This is your account name. Refresh from Hack Club to use the name on your address instead.</p>
				{/if}
			{:else}
				<p>You don't have a shipping address yet. Add one on Hack Club, then refresh.</p>
			{/if}
			<p>
				We ship to the primary address on your Hack Club account, using the name on that address.
				<a href="https://auth.hackclub.com/" target="_blank" rel="noopener noreferrer">Edit it on Hack Club</a>,
				then
				<button type="button" disabled={refreshing || purchasing} onclick={refreshFromHackClub}>
					{refreshing ? 'redirecting...' : 'refresh from Hack Club'}
				</button>.
			</p>

			<form
				onsubmit={(e) => {
					e.preventDefault();
					handlePurchase();
				}}
			>
				<label>
					Order notes (optional)
					<textarea maxlength={ORDER_NOTES_MAX} disabled={purchasing} bind:value={orderNotes}></textarea>
				</label>

				{#if purchaseError}
					<p>{purchaseError}</p>
				{/if}

				<button type="button" disabled={purchasing} onclick={() => (confirming = false)}>Cancel</button>
				<button type="submit" disabled={confirmDisabled}>
					{purchasing ? 'Purchasing...' : `Confirm (${totalCost}h)`}
				</button>
			</form>
		{:else}
			<form
				onsubmit={(e) => {
					e.preventDefault();
					openConfirm();
				}}
			>
				{#if item.variants.length > 0}
					<label>
						Variant
						<select bind:value={selectedVariantId} disabled={purchasing || purchaseSuccess}>
							{#each item.variants as variant (variant.variantId)}
								<option value={variant.variantId}>{variant.name} ({variant.cost}h)</option>
							{/each}
						</select>
					</label>
				{/if}

				{#if allowsQuantity}
					<label>
						Quantity
						<input
							type="number"
							min="1"
							max={MAX_QUANTITY}
							step="1"
							required
							disabled={purchasing || purchaseSuccess}
							bind:value={quantity}
						/>
					</label>
				{/if}

				<button type="submit" disabled={purchaseDisabled}>
					{purchasing ? 'Purchasing...' : purchaseLabel}
				</button>
			</form>
		{/if}
	{/if}
</div>
