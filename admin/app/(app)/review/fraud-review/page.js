import Link from "next/link";

export const metadata = { title: "Fraud Review" };

export default function FraudReviewPage() {
  return (
    <main>
      <Link href="/review">Back to review</Link>

      <h1>Fraud Review</h1>
      <p>The perm-reject queue for projects Joe silently rejected as fraud: permanently rejecting one shows the reason to the user and blocks all further submissions and edits. Each card shows type, user fraud / sus flags, submission count, trust score, Hackatime hours, Joe&apos;s outcome and justification, and searches by project, author or email. Admin-only; reviewers are sent back to Review.</p>

      <button type="button">Refresh</button>
      <button type="button">Pending perm-reject</button>
      <button type="button">Already perm-rejected</button>

      <h2>For each project</h2>
      <button type="button">Joe justification</button>
      <button type="button">View project</button>
      <button type="button">Permanently reject…</button>
      <button type="button">Edit metadata to undo</button>
      <button type="button">Reset Joe &amp; requeue</button>

      <h2>Permanently reject</h2>
      <p>A rejection reason shown to the user, an optional admin-only internal note, and whether to send the reason by email and Slack DM.</p>
      <button type="button">Cancel</button>
      <button type="button">Permanently reject</button>
    </main>
  );
}
