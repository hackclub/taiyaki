import Link from "next/link";

export const metadata = { title: "Transaction" };

export default async function TransactionPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Transaction #{id}</h1>
      <p>One shop purchase, event ticket or admin adjustment with its description, cost, created date, status and order notes, plus a warning when the buyer&apos;s balance is negative. Admin-only.</p>

      <Link href="/transactions">Back to all transactions</Link>
      <button type="button">Mark fulfilled</button>
      <button type="button">Mark unfulfilled</button>
      <button type="button">Refund</button>
      <button type="button">Reverse</button>
      <button type="button">Dismiss</button>

      <h2>User</h2>
      <p>The buyer&apos;s name, user ID, email, balance, Slack username and ID, phone number (and whether it&apos;s verified), shipping address from their primary Hack Club Auth address, and the editable user notes shared with the review dash.</p>
      <button type="button">View user</button>
      <button type="button">Edit user notes</button>
      <button type="button">Save</button>
      <button type="button">Cancel</button>

      <h2>Item</h2>
      <p>The shop item (image, name, description, list price, variant and shop) or event (title, slug, location) the transaction was for.</p>

      <h2>Balance adjustment history</h2>
      <p>Every admin hour adjustment for this user with hours, reason, date and active or reversed state.</p>
      <button type="button">Open adjustment</button>
    </main>
  );
}
