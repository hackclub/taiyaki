<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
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
		return `Buy for ${totalCost}h`;
	});

	// What's left after this order, rounded to tenths like the rest of the shop.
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

	// The − and + buttons beside the quantity field; typing still works too.
	function stepQuantity(delta: number) {
		const current = Number.isInteger(quantity) ? quantity : 1;
		quantity = Math.min(MAX_QUANTITY, Math.max(1, current + delta));
	}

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

	// Opened from the shop: step back to it. Pushing a fresh shop window would
	// leave this item underneath, so the shop's x (which goes back) would bring
	// the item up again, over and over. Opened from a link there's no shop
	// behind, so this window turns into the shop instead.
	function backToShop(e: MouseEvent) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		if (page.state.fromShop) history.back();
		else replaceState('', { window: 'shop' });
	}
</script>

<div class="shop-item">
	<!-- the title and the way back share one row. The window has no x here,
	     since back to shop is the way out. -->
	<div class="head">
		<h1>{item ? item.name : 'Shop item'}</h1>
		<a href="/app?window=shop" class="tk-button tk-button--ghost back" onclick={backToShop}>back to shop</a>
	</div>

	{#if loading}
		<p class="tk-muted">Loading…</p>
	{:else if error}
		<p class="tk-card" role="alert">{error}</p>
	{:else if item}
		<div class="layout">
			<!-- left: the photo, pinned while the buy side scrolls -->
			<div class="media">
				<figure class="photo" class:faded={!item.isActive}>
					{#if item.imageUrl}
						<img src={item.imageUrl} alt={item.name} />
					{:else}
						<span class="no-photo">no photo yet</span>
					{/if}
				</figure>
				<span class="sticker" aria-hidden="true">{unitCost}h</span>
			</div>

			<!-- right: what it is, then the buy box -->
			<div class="details">
				<!-- hidden while confirming so the confirm card fits on one screen -->
				{#if !confirming && (!item.isActive || item.maxPerUser || item.regions.length > 0)}
					<p class="tk-row tags">
						{#if !item.isActive}<span class="tk-tag tk-tag--danger">unavailable</span>{/if}
						{#if item.maxPerUser}
							<span class="tk-tag tk-tag--warn">max {item.maxPerUser} per person</span>
						{/if}
						{#each item.regions as region (region)}
							<span class="tk-tag tk-tag--blue">ships to {region}</span>
						{/each}
					</p>
				{/if}

				{#if item.description && !confirming}
					<p class="description">{item.description}</p>
				{/if}

				{#if !shopOpen}
					<p class="notice">The shop is closed right now. You can still look, but purchases are paused.</p>
				{/if}

				<!-- only the result is announced (errors use role="alert"), so screen
				     readers don't re-read the whole box on every quantity or variant change -->
				<section class="buy" class:confirming class:done={purchaseSuccess}>
					{#if purchaseSuccess}
						<div role="status">
							<h2>Order placed!</h2>
							<p>
								Your {item.name}{selectedVariant ? ` (${selectedVariant.name})` : ''}{orderQuantity > 1
									? ` × ${orderQuantity}`
									: ''} is on its way to the shop team.
							</p>
							{#if balance !== null}
								<p class="balance-line">You've got <strong>{balance}h</strong> left to spend.</p>
							{/if}
						</div>
						<a href="/app?window=shop" class="tk-button tk-button--grass" onclick={backToShop}>keep shopping</a>
					{:else if confirming}
						<h2>Confirm your order</h2>

						<div class="receipt">
							<p class="receipt-item">
								<span>
									{item.name}{selectedVariant ? ` (${selectedVariant.name})` : ''}{orderQuantity > 1
										? ` × ${orderQuantity}`
										: ''}
								</span>
								<strong>{totalCost}h</strong>
							</p>
							{#if balanceAfter !== null}
								<p class="receipt-after">
									<span>Balance after</span>
									<span>{balanceAfter}h</span>
								</p>
							{/if}
						</div>

						<h3>Shipping to</h3>
						<div class="address">
							{#if loadingAddress}
								<p class="tk-muted">Loading address…</p>
							{:else if addressError}
								<p role="alert">Couldn't load your address. Cancel and try again.</p>
							{:else if address}
								<p class="address-lines">
									<strong>{recipient}</strong><br />
									{address.line1}{#if address.line2}, {address.line2}{/if}<br />
									{address.city}, {address.state} {address.postalCode}, {address.country}
								</p>
								{#if address.nameSource === 'account'}
									<p class="tk-muted small">
										This is your account name. Refresh from Hack Club to use the name on your address instead.
									</p>
								{/if}
							{:else}
								<p>You don't have a shipping address yet. Add one on Hack Club, then refresh.</p>
							{/if}
						</div>
						<p class="small">
							We ship to your primary Hack Club address.
							<a href="https://auth.hackclub.com/" target="_blank" rel="noopener noreferrer">Edit it</a>, then
							<button
								type="button"
								class="tk-plain"
								disabled={refreshing || purchasing}
								onclick={refreshFromHackClub}
							>
								{refreshing ? 'redirecting…' : 'refresh'}</button
							>.
						</p>

						<form
							onsubmit={(e) => {
								e.preventDefault();
								handlePurchase();
							}}
						>
							<label for="order-notes">Order notes <span class="tk-muted">(optional)</span></label>
							<textarea
								id="order-notes"
								rows="1"
								maxlength={ORDER_NOTES_MAX}
								disabled={purchasing}
								placeholder="Anything the shop team should know?"
								bind:value={orderNotes}
							></textarea>

							{#if purchaseError}
								<p role="alert">{purchaseError}</p>
							{/if}

							<div class="tk-actions">
								<button type="submit" class="tk-button--grass" disabled={confirmDisabled}>
									{purchasing ? 'Purchasing…' : `Confirm (${totalCost}h)`}
								</button>
								<button
									type="button"
									class="tk-button--ghost"
									disabled={purchasing}
									onclick={() => (confirming = false)}>Cancel</button
								>
							</div>
						</form>
					{:else}
						<form
							onsubmit={(e) => {
								e.preventDefault();
								openConfirm();
							}}
						>
							{#if item.variants.length > 0}
								<fieldset class="variants">
									<legend>Pick one</legend>
									{#each item.variants as variant (variant.variantId)}
										<label class:selected={selectedVariantId === variant.variantId}>
											<input
												type="radio"
												name="variant"
												value={variant.variantId}
												disabled={purchasing}
												bind:group={selectedVariantId}
											/>
											<span class="variant-name">{variant.name}</span>
											<span class="variant-cost">{variant.cost}h</span>
										</label>
									{/each}
								</fieldset>
							{/if}

							{#if allowsQuantity}
								<div class="qty-row">
									<label for="quantity">How many?</label>
									<div class="stepper">
										<button
											type="button"
											aria-label="One fewer"
											disabled={purchasing || quantity <= 1}
											onclick={() => stepQuantity(-1)}>-</button
										>
										<input
											id="quantity"
											type="number"
											min="1"
											max={MAX_QUANTITY}
											step="1"
											required
											disabled={purchasing}
											bind:value={quantity}
										/>
										<button
											type="button"
											aria-label="One more"
											disabled={purchasing || quantity >= MAX_QUANTITY}
											onclick={() => stepQuantity(1)}>+</button
										>
									</div>
								</div>
							{/if}

							<div class="totals">
								<span class="total-label">Total</span>
								<strong class="total">{totalCost}h</strong>
							</div>
							{#if balance !== null}
								<p class="you-have">You have <strong>{balance}h</strong></p>
							{/if}

							<button type="submit" class="tk-button--grass buy-button" disabled={purchaseDisabled}>
								{purchasing ? 'Purchasing…' : purchaseLabel}
							</button>
						</form>
					{/if}
				</section>
			</div>
		</div>
	{/if}
</div>

<style>
	/* Windows swap the theme's blues for the frame's tans, so the shop's own
	   blue and the grass green are spelled out here to bring the colour back. */
	.shop-item {
		--blue: #0092ec;
		--blue-soft: #6dc0f5;
		--blue-pale: #eaf6fe;
	}

	/* title on the left, back to shop on the right */
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px 20px;
		margin-top: clamp(16px, 2.5vw, 28px);
		margin-bottom: 14px;
	}

	.head h1 {
		margin: 0;
		font-size: clamp(36px, 4.5vw, 56px);
	}

	.back {
		margin: 0 8px 6px 0;
		padding: 7px 18px 4px;
		font-size: 18px;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 28px clamp(28px, 4vw, 56px);
		align-items: start;
	}

	/* ---------- left: the photo ---------- */
	/* Square, and never taller than the room left under the title, so the
	   whole window fits on one screen without scrolling. */
	.media {
		position: relative;
		/* never smaller than 180px, so it can't shrink away on short screens */
		width: min(100%, max(180px, calc(90svh - 260px)));
		justify-self: center;
		padding: 14px 0 0 12px;
	}

	/* a white drawn box with a blue shadow, tipped a little like a polaroid */
	.photo {
		position: relative;
		isolation: isolate;
		margin: 0;
		padding: 10px;
		transform: rotate(-1.6deg);
		filter: drop-shadow(-10px 8px 0 var(--blue));
		transition: transform 180ms ease;
	}

	.photo::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: #fff;
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
	}

	.media:hover .photo {
		transform: rotate(0deg) scale(1.01);
	}

	.photo img,
	.no-photo {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		border-radius: 6px 5px 7px 6px;
		background: var(--blue-pale);
	}

	.photo img {
		object-fit: contain;
	}

	.no-photo {
		display: grid;
		place-items: center;
		color: var(--blue-soft);
		font-size: 26px;
		font-style: italic;
	}

	.faded {
		filter: drop-shadow(-10px 8px 0 var(--blue)) saturate(0.3);
		opacity: 0.75;
	}

	/* the price, as a round green sticker slapped on the photo's corner */
	.sticker {
		position: absolute;
		top: 0;
		right: -10px;
		z-index: 1;
		display: grid;
		place-items: center;
		min-width: 76px;
		height: 76px;
		padding: 5px 10px 0;
		border-radius: 50% 48% 52% 50% / 50% 52% 48% 50%;
		background: var(--grass);
		box-shadow: -5px 4px 0 var(--grass-deep);
		transform: rotate(8deg);
		color: #fff;
		font-size: 28px;
		font-weight: 700;
		line-height: 1;
		text-shadow: -2px 2px 0 var(--grass-deep);
	}

	/* ---------- right: details and buying ---------- */
	.tags {
		margin-bottom: 10px;
		gap: 8px;
	}

	.tk-tag--blue {
		--box-fill: var(--blue-pale);
		color: var(--blue);
	}

	.description {
		margin-bottom: 0.6em;
		font-size: 19px;
		line-height: 1.4;
		white-space: pre-line;
	}

	.notice {
		padding: 12px 16px 8px;
		border-left: 6px solid #e8a400;
		background: #fff1c9;
		color: #9a6b00;
		font-style: italic;
	}

	/* the buy box: white card, grass shadow; blue while confirming */
	.buy {
		position: relative;
		isolation: isolate;
		margin: 12px 0 4px 10px;
		padding: 16px 20px 12px;
		filter: drop-shadow(-9px 7px 0 var(--grass));
	}

	.buy::before {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: #fff;
		border-radius: 11px 9px 10px 12px / 10px 12px 9px 11px;
		transform: rotate(-0.3deg);
	}

	.buy.confirming {
		filter: drop-shadow(-9px 7px 0 var(--blue));
	}

	.buy h2 {
		margin-bottom: 0.3em;
		font-size: 23px;
		color: var(--blue);
	}

	.buy h3 {
		margin: 10px 0 6px;
		font-size: 19px;
		color: var(--ink);
	}

	.buy p {
		margin-bottom: 0.5em;
	}

	.buy form {
		max-width: none;
		gap: 4px;
	}

	.buy label {
		font-size: 18px;
	}

	/* variants as chips side by side instead of a dropdown */
	.variants {
		flex-direction: row;
		flex-wrap: wrap;
		gap: 8px 10px;
		margin-bottom: 10px;
	}

	.variants legend {
		margin-bottom: 6px;
		font-size: 18px;
		color: var(--ink);
	}

	.variants label {
		align-items: center;
		gap: 10px;
		padding: 7px 14px 4px;
		font-size: 18px;
		cursor: var(--cursor-hand);
		--box-fill: var(--blue-pale);
		--box-shadow: 0 0 0 transparent;
		transition: transform 120ms ease;
	}

	.variants label:hover {
		transform: translate(2px, -2px);
	}

	.variants label.selected {
		--box-fill: var(--grass-bg);
		--box-shadow: -6px 5px 0 var(--grass-deep);
		color: var(--grass-deep);
	}

	/* the radio stays for keyboards and screen readers; the card shows the choice */
	.variants input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.variants label:has(input:focus-visible) {
		outline: 3px solid var(--blue);
		outline-offset: 3px;
	}

	.variant-cost {
		font-weight: 700;
	}

	/* quantity: "how many?" then − [n] + on one line */
	.qty-row {
		display: flex;
		align-items: center;
		gap: 14px;
		margin-bottom: 4px;
	}

	.stepper {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.stepper button {
		width: 38px;
		height: 38px;
		margin: 0 4px 4px;
		padding: 3px 0 0;
		--box-fill: var(--blue);
		--box-shadow: -3px 3px 0 var(--blue-soft);
		color: #fff;
		font-size: 22px;
		font-style: normal;
	}

	/* the id outranks the theme's long input:not(...) selector */
	.stepper input#quantity {
		width: 64px;
		margin: 0 2px 4px;
		padding: 8px 6px 5px;
		font-size: 19px;
		text-align: center;
		background: var(--blue-pale);
		-moz-appearance: textfield;
		appearance: textfield;
	}

	.stepper input::-webkit-inner-spin-button,
	.stepper input::-webkit-outer-spin-button {
		appearance: none;
		margin: 0;
	}

	.totals {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		margin-top: 6px;
		padding-top: 10px;
		border-top: 3px dashed var(--blue-pale);
	}

	.total-label {
		color: var(--ink);
		font-size: 19px;
		font-style: normal;
		font-weight: 700;
	}

	.totals .total {
		font-size: 32px;
		line-height: 1;
		color: var(--grass-deep);
	}

	.you-have {
		margin: 2px 0 0;
		text-align: right;
		font-size: 16px;
		color: var(--ink);
	}

	.buy-button {
		align-self: stretch;
		margin: 10px 0 6px 6px;
		padding: 9px 20px 6px;
		font-size: 24px;
		font-style: normal;
		text-align: center;
	}

	/* ---------- confirm step ---------- */
	.receipt {
		padding: 10px 16px 2px;
		border-radius: 10px 8px 11px 9px;
		background: var(--blue-pale);
	}

	.receipt p {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 0.2em;
	}

	.receipt-after {
		color: var(--ink);
		font-size: 16px;
	}

	.receipt-item strong {
		color: var(--grass-deep);
		font-size: 22px;
	}


	.address {
		padding: 10px 14px 2px;
		font-size: 18px;
		border: 3px dashed var(--blue-soft);
		border-radius: 12px 10px 11px 13px;
	}

	.address-lines {
		line-height: 1.35;
	}

	.small {
		font-size: 15px;
		line-height: 1.35;
	}

	.small .tk-plain {
		font-size: inherit;
		font-style: normal;
	}

	.buy textarea {
		margin: 0 0 6px;
		padding: 8px 14px 6px;
		font-size: 18px;
		resize: vertical;
	}

	.buy label[for='order-notes'] {
		margin-top: 6px;
	}

	.buy .tk-actions button {
		margin: 4px 10px 6px 6px;
		padding: 8px 20px 5px;
		font-size: 20px;
	}

	/* ---------- done ---------- */
	.buy.done {
		filter: drop-shadow(-9px 7px 0 var(--grass-deep));
	}

	.buy.done::before {
		background: var(--grass-bg);
	}

	/* dark green on the light green card: white was too faint to read */
	.buy.done h2 {
		color: var(--grass-deep);
		font-size: 32px;
	}

	.buy.done p {
		color: var(--grass-deep);
	}

	.balance-line strong {
		font-size: 26px;
	}

	/* stacked on narrow windows: photo on top, smaller */
	@media (max-width: 820px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}

		.media {
			width: min(100%, 300px);
		}
	}

	/* short screens (a phone on its side): a modest photo instead of a sliver */
	@media (max-height: 560px) {
		.media {
			width: min(100%, 220px);
		}
	}
</style>
