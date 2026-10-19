import Link from "next/link";

export const metadata = { title: "Review Stats" };

export default function ReviewStatsPage() {
  return (
    <main>
      <Link href="/review">Back to Review</Link>

      <h1>Review Stats</h1>
      <p>Review throughput for the last 30 days (average and median review time, longest wait, current longest wait and reviews completed) plus breakdown tabs. Available to reviewers and admins; event viewers are sent to Home.</p>

      <button type="button">Retry</button>
      <button type="button">Projects</button>
      <button type="button">Leaderboard</button>
      <button type="button">Hours</button>
      <button type="button">Median Review Time</button>

      <h2>Projects</h2>
      <p>A chart of project flow through the reviewer and fraud gates, a matrix of where every project&apos;s latest submission sits (reviewer approved / pending / rejected against fraud passed / pending / failed), Approved / In-flight / Rejected / Silent reject totals, fraud queue, review queue and reviewed counts, this week&apos;s shipped, fraud-checked and reviewed counts, and a 30-day projects chart.</p>

      <h2>Leaderboard</h2>
      <p>Reviewers ranked by number of reviews.</p>
      <button type="button">All Time</button>
      <button type="button">This Week</button>
      <button type="button">Today</button>

      <h2>Hours</h2>
      <p>Tracked, un-submitted, submitted, in-review, approved (with weighted grants) and rejected hour totals, and a project distribution by hours chart (unshipped, shipped or approved).</p>

      <h2>Median Review Time</h2>
      <p>This week&apos;s median fraud check and review times, the last project&apos;s fraud check and review times, and weekly-average charts for both.</p>
    </main>
  );
}
