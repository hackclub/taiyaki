import Link from "next/link";

export const metadata = { title: "Fraud Queue" };

export default function FraudQueuePage() {
  return (
    <main>
      <Link href="/review">Back to review</Link>

      <h1>Fraud Queue</h1>
      <p>Tracks projects going through Joe fraud review: totals, how many are in the queue or not yet submitted to Joe, passed / failed counts, average and median resolved wait, longest pending wait and average trust score, with a search by project, author, email or Joe project ID. Admin-only; reviewers are sent back to Review.</p>

      <button type="button">Refresh</button>

      <h2>In Fraud Queue</h2>
      <p>Projects still waiting on Joe, with status, type, user fraud / sus flags, submission count, fraud and overall wait, Joe ID, trust score, justification, and why it hasn&apos;t been submitted to Joe yet.</p>

      <h2>Not In Fraud Queue</h2>
      <p>Projects Joe has resolved, with the same details plus Joe&apos;s outcome, reviewed-at time and outcome reason.</p>

      <h2>For each project</h2>
      <button type="button">Open review</button>
      <button type="button">Joe justification</button>
      <button type="button">Outcome reason</button>
    </main>
  );
}
