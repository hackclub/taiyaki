import Link from "next/link";

export const metadata = { title: "New Community Event" };

export default function NewCommunityEventPage() {
  return (
    <main>
      <Link href="/community-events">Back to Community Events</Link>

      <h1>New Community Event</h1>
      <p>Create a community event with a name, start and end times (ISO 8601 UTC), tagline, Markdown join info, an optional action URL and button label (shown on /app and /app/community), a Markdown description and an active flag. Admin-only.</p>

      <button type="button">Create Event</button>
      <Link href="/community-events">Cancel</Link>
    </main>
  );
}
