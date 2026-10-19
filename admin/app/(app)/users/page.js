export const metadata = { title: "Users" };

export default function UsersPage() {
  return (
    <main>
      <h1>Users</h1>
      <p>A server-paginated list of every user (50 per page), searchable by name, email, Slack ID, Hackatime ID or @slack-username and sortable by most recent, highest, lowest or longest-ever streak. Each user shows their contact details, roles, onboarding state, project count, Hackatime / submitted / approved hours, spendable balance (flagged when negative), streak, address, referral info and custom Hackatime start date. Admin-only; hours adjustments are superadmin-only.</p>

      <button type="button">Refresh</button>
      <button type="button">Previous</button>
      <button type="button">Next</button>

      <h2>For each user</h2>
      <button type="button">Open in Projects</button>
      <button type="button">View Transactions</button>
      <button type="button">Edit</button>
      <button type="button">Save &amp; Recalc</button>
      <button type="button">Cancel</button>
      <button type="button">Flag as Fraud</button>
      <button type="button">Flag as Sus</button>
      <button type="button">Bypass IDV</button>
      <button type="button">Ban User</button>

      <h2>User Notes</h2>
      <p>The editable internal note on the user, shared with the review dash.</p>
      <button type="button">Edit user notes</button>
      <button type="button">Save</button>
      <button type="button">Cancel</button>

      <h2>Hours adjustment (superadmin)</h2>
      <p>Award (positive) or deduct (negative) hours with a reason; it is recorded in the transactions ledger and refundable from there.</p>
      <button type="button">Adjust hours</button>
      <button type="button">Apply</button>
      <button type="button">Cancel</button>

      <h2>Projects</h2>
      <p>Each of the user&apos;s projects with type, Hackatime hours, locked state and latest submission status.</p>
      <button type="button">Open project</button>
    </main>
  );
}
