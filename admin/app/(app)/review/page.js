import Link from "next/link";

export const metadata = { title: "Project Review" };

export default function ReviewPage() {
  return (
    <main>
      <h1>Project Review</h1>
      <p>The reviewer gallery: every pending submission in the review queue as a grid or list card with type, Hackatime hours, wait time, who is currently reviewing it, priority-queue reason and a &quot;Your re-review&quot; badge; opening a card goes to its review page. Available to reviewers and admins; the queue also re-polls the fraud platform every 5 minutes.</p>

      <Link href="/review/stats">Stats</Link>
      <Link href="/review/settings">Settings</Link>
      <Link href="/fraud-review">Fraud Gallery</Link>
      <button type="button">Refresh Queue</button>
      <button type="button">Retry</button>

      <h2>Search and filters</h2>
      <p>Search by project, author, Slack ID, event, type or project ID (optionally scoped to one field), filter by project type and by event chips (one per event, defaulting to the most upcoming event).</p>
      <button type="button">Windows Playable</button>
      <button type="button">Mac Playable</button>
      <button type="button">Linux Playable</button>
      <button type="button">Web Playable</button>
      <button type="button">Cross Platform Playable</button>
      <button type="button">Hardware</button>
      <button type="button">Mobile App</button>
      <button type="button">Clear filters</button>
      <button type="button">No event</button>
      <button type="button">Clear event filter</button>

      <h2>Pending Queue</h2>
      <p>Pending submissions, hiding ones you already voted on, ones another reviewer is actively reviewing and ones sent to second review.</p>
      <button type="button">Grid View</button>
      <button type="button">List View</button>
      <button type="button">Longest wait</button>
      <button type="button">Shortest wait</button>
      <button type="button">Most hours</button>
      <button type="button">Least hours</button>
      <button type="button">Random</button>
      <button type="button">Priority queue</button>
      <button type="button">My re-reviews</button>
      <button type="button">All</button>
      <button type="button">Reviewed</button>
      <button type="button">Unreviewed</button>
      <button type="button">Bought</button>
      <button type="button">Hasn&apos;t bought</button>
      <button type="button">Can buy if approved</button>

      <h2>For each project</h2>
      <button type="button">Open review</button>
      <button type="button">Demo</button>
      <button type="button">Readme</button>

      <h2>Second Review</h2>
      <p>Admin-only: submissions reviewers escalated (send to admin), oldest first, with who sent them and their note. Only admins can approve, reject or return these to the reviewer queue.</p>

      <h2>Frauded</h2>
      <p>Only shown while searching: projects silently rejected by fraud review (the user still sees them as pending).</p>

      <h2>My Past Reviews</h2>
      <p>Projects you have reviewed, one card per project with your latest verdict and how many times it was reviewed. Collapsed by default.</p>
      <button type="button">My Past Reviews</button>

      <h2>All Past Reviews</h2>
      <p>Every reviewer&apos;s finalized reviews, with the reviewer&apos;s name. Collapsed by default.</p>
      <button type="button">All Past Reviews</button>
    </main>
  );
}
