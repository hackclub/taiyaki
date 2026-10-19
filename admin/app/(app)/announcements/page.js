import Link from "next/link";

export const metadata = { title: "Announcements" };

export default function AnnouncementsPage() {
  return (
    <main>
      <h1>Announcements</h1>
      <p>Lists every announcement shown to users in the Horizons app, with a title search, its preview text, created date, target events (or &quot;Everyone&quot;) and Inactive / On open / Tag badges. Available to admins and event viewers.</p>

      <Link href="/announcements/new">New Announcement</Link>

      <h2>For each announcement</h2>
      <button type="button">View/Edit</button>
    </main>
  );
}
