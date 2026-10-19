export const metadata = { title: "Transactions" };

export default function TransactionsPage() {
  return (
    <main>
      <h1>Transactions</h1>
      <p>The unified ledger of shop purchases, event tickets and admin hour adjustments, with totals for each kind, filters by kind, fulfillment and refund state, and a search by user (email, name, Slack ID) or item (description, item, event slug), plus transaction ID. Users with a negative balance get a warning badge and shop rows show order notes and a &quot;Ships to&quot; name. Admin-only.</p>

      <button type="button">Flat</button>
      <button type="button">By User</button>

      <h2>Filters</h2>
      <p>In the by-user view an item picker narrows the list to one shop item (it defaults to the travel grant).</p>
      <button type="button">All</button>
      <button type="button">Shop</button>
      <button type="button">Tickets</button>
      <button type="button">Admin Adj</button>
      <button type="button">Fulfilled</button>
      <button type="button">Unfulfilled</button>
      <button type="button">Hide refunded</button>
      <button type="button">Only refunded</button>
      <button type="button">Search by user</button>
      <button type="button">Search by item</button>
      <button type="button">Export CSV</button>
      <button type="button">Refresh</button>
      <button type="button">Dismiss</button>

      <h2>For each transaction</h2>
      <p>ID, kind, user, target, description, cost, status (Pending / Fulfilled / Refunded) and date.</p>
      <button type="button">Open transaction</button>
      <button type="button">Fulfill</button>
      <button type="button">Unfulfill</button>
      <button type="button">Refund</button>

      <h2>For each user (By User view)</h2>
      <p>The user&apos;s held event tickets, balance, transaction count, net cost and fulfilled / pending / refunded counts, with bulk actions over the rows shown.</p>
      <button type="button">Fulfill all</button>
      <button type="button">Unfulfill all</button>
      <button type="button">Refund all</button>
    </main>
  );
}
