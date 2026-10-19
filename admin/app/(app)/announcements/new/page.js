import Link from "next/link";

export const metadata = { title: "New Announcement" };

export default function NewAnnouncementPage() {
  return (
    <main>
      <Link href="/announcements">Back to Announcements</Link>

      <h1>New Announcement</h1>
      <p>Write a new announcement with a title, one-line preview text and a Markdown body (with a live preview), tag the events it targets (none means everyone), and choose whether it shows on open, shows as a floating tag and is active. Available to admins and event viewers.</p>

      <button type="button">Create Announcement</button>
      <Link href="/announcements">Cancel</Link>
    </main>
  );
}
