<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { api } from '#lib/api/index.ts';
	import type { components } from '#lib/api/index.ts';

	type ShopItem = components['schemas']['ShopItemResponse'];
	type Order = components['schemas']['UserTransactionResponse'];

	let items = $state<ShopItem[]>([]);
	let balance = $state<number | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let shopOpen = $state(true);

	let orders = $state<Order[]>([]);
	let ordersLoading = $state(true);
	let ordersError = $state<string | null>(null);

	onMount(() => {
		loadItems();
		loadOrders();
	});

	// Opens the item in its own window on top of the shop, so back (or
	// closing it) returns here. The href still works for a new tab.
	function openItem(e: MouseEvent, itemId: number) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', { window: 'shop-item', itemId });
	}

	async function loadItems() {
		try {
			const [itemsRes, balanceRes, accessRes] = await Promise.all([
				api.GET('/api/shop/items'),
				api.GET('/api/shop/auth/balance').catch(() => null),
				api.GET('/api/shop/auth/access').catch(() => null)
			]);
			if (itemsRes.error) {
				error = 'Failed to load items';
			} else {
				items = itemsRes.data ?? [];
			}
			if (balanceRes?.data) balance = balanceRes.data.balance;
			if (accessRes?.data) shopOpen = accessRes.data.open;
		} catch {
			error = 'Failed to load items';
		} finally {
			loading = false;
		}
	}

	async function loadOrders() {
		try {
			const { data, error: apiError } = await api.GET('/api/shop/auth/transactions');
			if (apiError) {
				ordersError = 'Failed to load orders';
			} else {
				orders = data ?? [];
			}
		} catch {
			ordersError = 'Failed to load orders';
		} finally {
			ordersLoading = false;
		}
	}

	function orderName(order: Order): string {
		if (order.item) {
			return order.item.name + (order.variant ? ` — ${order.variant.name}` : '');
		}
		return order.itemDescription;
	}

	function orderStatus(order: Order): string {
		if (order.refundedAt) return 'Refunded';
		if (order.isFulfilled) return 'Fulfilled';
		return 'Processing';
	}

	function formatDate(iso: string): string {
		return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	}
</script>

<section class="hero">
	<div class="title">
		<h1>Shop</h1>
		<p class="balance">you've got {balance ?? '…'} beans!</p>
	</div>
	<p class="tk-onSky">Spend your approved hours on prizes.</p>
</section>

{#if !shopOpen}
	<!-- the same space above and below the items (.section-gap) -->
	<p class="tk-card section-gap-below">
		The shop is closed right now. You can still browse, but purchases are paused.
	</p>
{/if}

{#if loading}
	<p class="tk-onSky">Loading…</p>
{:else if error}
	<p class="tk-card" role="alert">{error}</p>
{:else if items.length === 0}
	<p class="tk-onSky">No items yet. Check back soon!</p>
{:else}
	<div class="tk-grid">
		{#each items as item (item.itemId)}
			<svelte:element
				this={item.isActive ? 'a' : 'div'}
				href={item.isActive ? `/app?window=shop-item&item=${item.itemId}` : undefined}
				onclick={item.isActive ? (e: MouseEvent) => openItem(e, item.itemId) : undefined}
				class="tk-tile"
				class:unavailable={!item.isActive}
			>
				{#if item.imageUrl}
					<img src={item.imageUrl} alt="" class="tk-tile-cover tk-tile-cover--whole" />
				{/if}
				<div class="tk-tile-body">
					<h3>{item.name}</h3>
					<p class="tk-row">
						<span class="tk-tag tk-tag--grass">{item.cost}h</span>
						{#if !item.isActive}<span class="tk-tag tk-tag--danger">unavailable</span>{/if}
					</p>
				</div>
			</svelte:element>
		{/each}
	</div>
{/if}

<section class="tk-card section-gap-above">
	<h2>Your orders</h2>
	{#if ordersLoading}
		<p class="tk-muted">Loading…</p>
	{:else if ordersError}
		<p role="alert">{ordersError}</p>
	{:else if orders.length === 0}
		<p class="tk-muted">No orders yet.</p>
	{:else}
		<ul class="tk-list">
			{#each orders as order (order.transactionId)}
				<li>
					<span><strong>{orderName(order)}</strong> <span class="tk-muted">{formatDate(order.createdAt)}</span></span>
					<span class="tk-row">
						<span class="tk-tag">{order.cost}h</span>
						<span class="tk-tag" class:tk-tag--grass={orderStatus(order) === 'Fulfilled'}>{orderStatus(order)}</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	/* the subtitle sits close to the items (or "no items yet") below it */
	.hero {
		margin-bottom: 8px;
	}

	/* the heading on the left, the balance as plain text on the right */
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
	}

	/* kept clear of the window's x, which is pinned to the frame's top right
	   (it covers the last ~100px of the frame; the content already stops
	   10–60px short of that, depending on the window's width) */
	.balance {
		margin: 0 90px 0 0;
		font-size: 26px;
		color: var(--text-accent);
	}

	.unavailable {
		opacity: 0.6;
	}

	/* The closed-shop notice above the items and the orders card below them
	   sit the same distance away (they were 37px and 52px apart). */
	.section-gap-below {
		margin-bottom: 44px;
	}

	.section-gap-above {
		margin-top: 44px;
	}
</style>
