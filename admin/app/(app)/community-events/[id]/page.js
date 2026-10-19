import Link from "next/link";

export const metadata = { title: "Community Event" };

export default function CommunityEventPage() {
  return (
    <main>
      <Link href="/community-events">Back to Community Events</Link>

      <h1>Community Event</h1>
      <p>Shows one community event&apos;s name, start/end times, tagline and its raw Markdown join info and description. Admin-only.</p>

      <button type="button">Edit</button>
      <button type="button">Retry</button>

      <h2>Edit Event</h2>
      <p>Change the name, start and end (ISO 8601 UTC), tagline, Markdown join info, action URL and button label, Markdown description and the active flag.</p>
      <button type="button">Save Changes</button>
      <button type="button">Cancel</button>

      <h2>Danger zone</h2>
      <button type="button">Delete Event</button>
    </main>
  );
}
