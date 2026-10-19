import Link from "next/link";

export const metadata = { title: "Community Events" };

export default function CommunityEventsPage() {
  return (
    <main>
      <h1>Community Events</h1>
      <p>Lists current and upcoming community events (calls and hangouts shown on the user app), hiding ones that ended more than 48 hours ago, with a name search, start/end times, tagline and an Inactive badge. Admin-only.</p>

      <Link href="/community-events/all">View All</Link>
      <Link href="/community-events/new">New Event</Link>

      <h2>For each event</h2>
      <button type="button">View/Edit</button>
    </main>
  );
}
