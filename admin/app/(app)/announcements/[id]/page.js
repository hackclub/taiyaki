import Link from "next/link";

export const metadata = { title: "Edit Announcement" };

export default function EditAnnouncementPage() {
  return (
    <main>
      <Link href="/announcements">Back to Announcements</Link>

      <h1>Edit Announcement</h1>
      <p>Edit an existing announcement&apos;s title, preview text and Markdown body (with a live preview), pick which events it targets (none means everyone), and toggle show on open, show as tag and active. Available to admins and event viewers.</p>

      <button type="button">Save Changes</button>
      <Link href="/announcements">Cancel</Link>
      <button type="button">Delete</button>
      <button type="button">Confirm delete</button>
      <button type="button">Keep</button>
    </main>
  );
}
