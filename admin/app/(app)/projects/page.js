export const metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <main>
      <h1>Projects</h1>
      <p>Every project with its owner, Slack ID, status of the latest submission, type, Hackatime hours, submission count and Deleted / Fraud / Sus / Locked / Double-dip / Priority Queue badges, sorted by date shipped (newest first) by default. Admin-only; also where admins freeze submissions.</p>

      <button type="button">Freeze Submissions</button>
      <button type="button">Freeze All Submissions</button>
      <button type="button">Refresh</button>

      <h2>Search and filters</h2>
      <p>Search all fields or just title, user (name/email), Slack ID, description, code URL, playable URL, project ID or Airtable ID. The filters panel also has show fraud, show sus and show deleted checkboxes and a sort-by picker (date shipped, date created, title, user name, status, Hackatime hours, approved hours or Manifest double-dip).</p>
      <button type="button">Filters</button>
      <button type="button">Priority (50+ hrs)</button>
      <button type="button">Priority Queue</button>
      <button type="button">All</button>
      <button type="button">Single</button>
      <button type="button">Multiple</button>
      <button type="button">Double-dipped only</button>
      <button type="button">Pending</button>
      <button type="button">Approved</button>
      <button type="button">Rejected</button>
      <button type="button">Windows Playable</button>
      <button type="button">Mac Playable</button>
      <button type="button">Linux Playable</button>
      <button type="button">Web Playable</button>
      <button type="button">Cross Platform Playable</button>
      <button type="button">Hardware</button>
      <button type="button">Mobile App</button>
      <button type="button">Clear</button>
      <button type="button">Sort ascending</button>

      <h2>For each project</h2>
      <button type="button">Open project</button>
    </main>
  );
}
