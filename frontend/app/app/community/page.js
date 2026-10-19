import Link from "next/link";

export const metadata = { title: "Community Events" };

export default function CommunityPage() {
  return (
    <main>
      <h1>Community Events</h1>
      <p>Upcoming and live community events grouped by month. Pick an event to see its date and time, tagline, description and how to join.</p>

      <h2>Selected event</h2>
      <p>The selected event&apos;s details, with a live badge and a join button while it&apos;s running.</p>
      <button type="button">Join now</button>

      <h2>For each event</h2>
      <button type="button">Select event</button>

      <Link href="/app">Back</Link>
    </main>
  );
}
