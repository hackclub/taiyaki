export const metadata = { title: "Reviewer Payouts" };

export default function ReviewerPayoutsPage() {
  return (
    <main>
      <h1>Reviewer Payouts</h1>
      <p>Pays reviewers hours for reviews done: 1h per 15 reviews, or 1h per 5 for post-cutoff reviews when the boosted flag is on, in whole blocks with leftovers carried over. Lists every reviewer (filterable by name or user ID) with pre- and post-cutoff review counts, unpaid counts, carryover, owed and paid hours and last payout. Admins can view; toggling flags and paying out is superadmin-only.</p>

      <h2>For each reviewer</h2>
      <p>Expanding a reviewer shows their payout history (hours, reviews counted, rate, refunded state, transaction and who paid).</p>
      <button type="button">Show payout history</button>
      <button type="button">Enabled</button>
      <button type="button">1h/5 on</button>
      <button type="button">Pay owed hours</button>
    </main>
  );
}
