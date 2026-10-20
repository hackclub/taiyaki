<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import type { components } from '$lib/api';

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

<a href="/app">Back</a>

<h1>Shop</h1>

<p>Your balance: {balance !== null ? `${balance} hours` : '...'}</p>

{#if !shopOpen}
	<p>The shop is closed right now. You can still browse, but purchases are paused.</p>
{/if}

{#if loading}
	<p>Loading…</p>
{:else if error}
	<p>{error}</p>
{:else if items.length === 0}
	<p>No items yet.</p>
{:else}
	<ul>
		{#each items as item (item.itemId)}
			<li>
				{#if item.imageUrl}
					<img src={item.imageUrl} alt={item.name} />
				{/if}
				{#if item.isActive}
					<a href="/app/shop/{item.itemId}">{item.name}</a>
				{:else}
					{item.name} (unavailable)
				{/if}
				— {item.cost}h
			</li>
		{/each}
	</ul>
{/if}

<section>
	<h2>Your orders</h2>
	{#if ordersLoading}
		<p>Loading…</p>
	{:else if ordersError}
		<p>{ordersError}</p>
	{:else if orders.length === 0}
		<p>No orders yet.</p>
	{:else}
		<ul>
			{#each orders as order (order.transactionId)}
				<li>
					{orderName(order)} — {order.cost}h — {formatDate(order.createdAt)} — {orderStatus(order)}
				</li>
			{/each}
		</ul>
	{/if}
</section>
