import Link from "next/link";

export const metadata = { title: "Event" };

export default function EventPage() {
  return (
    <main>
      <Link href="/events">Back to Events</Link>

      <h1>Event</h1>
      <p>Shows one event&apos;s details and stats: pinned users, how many met or haven&apos;t met the hour goal, yesterday&apos;s DAU, 30-day pinned and DAU charts, a signups-by-qualification chart (approved, shipped or unshipped hours) and the ticket attendee list. Available to admins and event viewers.</p>

      <button type="button">Export CSV</button>
      <button type="button">Edit Event</button>
      <button type="button">Retry</button>

      <h2>Attendees</h2>
      <p>Everyone holding a ticket, with name, email, ticket date and hours spent.</p>
      <button type="button">Refresh</button>

      <h2>Edit Event</h2>
      <p>Change the title, location, country, image URL, start and end dates, hour goal, ticket threshold, ticket cost, whether tickets are open for purchase, the active flag and the description.</p>
      <button type="button">Save Changes</button>
      <button type="button">Cancel</button>
    </main>
  );
}
