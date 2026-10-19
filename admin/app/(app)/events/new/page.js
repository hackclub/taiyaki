import Link from "next/link";

export const metadata = { title: "Create New Event" };

export default function NewEventPage() {
  return (
    <main>
      <h1>Create New Event</h1>
      <p>Create an event with a slug, title, description, image URL, location, country, start and end dates, hour goal, optional ticket threshold and ticket cost (with a tickets-open toggle) and an active flag. Admin-only; event viewers are sent back to Events.</p>

      <Link href="/events">Back to Events</Link>
      <button type="button">Create Event</button>
      <Link href="/events">Cancel</Link>
    </main>
  );
}
