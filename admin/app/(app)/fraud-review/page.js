import Link from "next/link";

export const metadata = { title: "Fraud Gallery" };

export default function FraudGalleryPage() {
  return (
    <main>
      <h1>Fraud Gallery</h1>
      <p>A grid or list of every submitted project for fraud triage, showing type, event, current Hackatime hours, Joe fraud result (Flagged / Passed / no fraud review), the reviewer verdict and any priority-queue reason; each card opens the project in Joe. Admin-only; reviewers are sent back to Review.</p>

      <Link href="/review">Back to review</Link>
      <Link href="/review/stats">Stats</Link>
      <Link href="/review/fraud-queue">Fraud Queue</Link>
      <Link href="/review/fraud-review">Fraud Review</Link>
      <button type="button">Refresh</button>

      <h2>Search and filters</h2>
      <p>Search by project, author, Slack ID, event, type or project / Joe ID (optionally scoped to one field), and filter by event chips (one per event, defaulting to the most upcoming event).</p>
      <button type="button">No event</button>
      <button type="button">Clear event filter</button>
      <button type="button">Grid View</button>
      <button type="button">List View</button>

      <h2>Sort and filter chips</h2>
      <button type="button">Longest wait</button>
      <button type="button">Shortest wait</button>
      <button type="button">Most hours</button>
      <button type="button">Least hours</button>
      <button type="button">Priority queue</button>
      <button type="button">All</button>
      <button type="button">Reviewed</button>
      <button type="button">Unreviewed</button>
      <button type="button">Approved</button>
      <button type="button">Rejected</button>
      <button type="button">Unreviewed</button>
      <button type="button">Bought</button>
      <button type="button">Hasn&apos;t bought</button>
      <button type="button">Can buy if approved</button>

      <h2>For each project</h2>
      <button type="button">Open in Joe fraud review</button>
    </main>
  );
}
