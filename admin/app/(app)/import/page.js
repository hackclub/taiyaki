export const metadata = { title: "Import/Export CSV" };

export default function ImportExportPage() {
  return (
    <main>
      <h1>Import/Export CSV</h1>
      <p>Upload a YSWS project submissions CSV to bulk-import users and projects (rows with overlapping GitHub URLs or Hackatime projects are skipped), or export every user as a CSV. Superadmin-only.</p>

      <h2>Export Users CSV</h2>
      <p>Downloads all users with Slack username, Slack ID and lifecycle milestones (sign-up, Hackatime link, first project, first submission, pinned event).</p>
      <button type="button">Export CSV</button>

      <h2>Upload CSV</h2>
      <p>Pick a .csv file, then map its columns to the import fields (Email is required; First Name, Last Name, Code URL, Description, Hackatime Project, Slack ID and Hackatime Start Date are optional) and check a preview of the first five mapped rows.</p>
      <button type="button">Import</button>

      <h2>Results</h2>
      <p>After an import: total rows, projects created, users created and skipped, plus tables of per-row errors and skip reasons.</p>
    </main>
  );
}
