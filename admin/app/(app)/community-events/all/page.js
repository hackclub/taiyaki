import Link from "next/link";

export const metadata = { title: "All Community Events" };

export default function AllCommunityEventsPage() {
  return (
    <main>
      <h1>All Community Events</h1>
      <p>Lists every community event, past ones included, newest start first, with a name search and Inactive / Ended badges. Admin-only.</p>

      <Link href="/community-events">Back</Link>
      <Link href="/community-events/new">New Event</Link>

      <h2>For each event</h2>
      <button type="button">View/Edit</button>
    </main>
  );
}
