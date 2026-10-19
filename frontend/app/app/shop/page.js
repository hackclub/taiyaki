import Link from "next/link";

export const metadata = { title: "Shop" };

export default function ShopPage() {
  return (
    <main>
      <h1>Shop</h1>
      <p>Spend your hours on swag, grants, and more. Browse items in the Shop tab, or switch to the Orders tab to see what you&apos;ve bought. You can still browse while the shop is closed, but purchases are paused.</p>

      <button type="button">Shop</button>
      <button type="button">Orders</button>

      <h2>Filters</h2>
      <p>Filter items by category (several at once) and by region, each with an All option.</p>
      <button type="button">All</button>
      <button type="button">Category</button>
      <button type="button">Region</button>

      <h2>For each item</h2>
      <button type="button">View item</button>

      <h2>Orders</h2>
      <p>Your past orders with their cost, date and whether they&apos;re processing, fulfilled or refunded.</p>

      <h2>For each order</h2>
      <button type="button">View item</button>

      <Link href="/app">Back</Link>
    </main>
  );
}
