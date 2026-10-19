import Link from "next/link";

export const metadata = { title: "Event Shop Item" };

export default function EventShopItemPage() {
  return (
    <main>
      <h1>Event Shop Item</h1>
      <p>One event shop item (such as travel stipends): name, cost in hours with roughly how many days of coding that is, regions, description and your balance. Pick a variant and quantity, then purchase.</p>

      <button type="button">Select variant</button>
      <button type="button">Decrease quantity</button>
      <button type="button">Increase quantity</button>
      <button type="button">Purchase</button>

      <h2>Confirm Order</h2>
      <p>Shows the item, total cost, your balance after purchase and the primary shipping address on your Hack Club account, with an optional order notes field.</p>
      <a href="https://auth.hackclub.com/">Edit it on Hack Club</a>
      <button type="button">Refresh from Hack Club</button>
      <button type="button">Cancel</button>
      <button type="button">Confirm</button>

      <Link href="/app/events/shop">Back</Link>
    </main>
  );
}
