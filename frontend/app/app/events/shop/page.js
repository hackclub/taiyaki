import Link from "next/link";

export const metadata = { title: "Event Shop" };

export default function EventShopPage() {
  return (
    <main>
      <h1>Event Shop</h1>
      <p>Shop items for your pinned event, each with its cost in hours and variants. You can still browse while the shop is closed, but purchases are paused.</p>

      <h2>For each item</h2>
      <button type="button">View item</button>

      <Link href="/app/events">Back</Link>
    </main>
  );
}
