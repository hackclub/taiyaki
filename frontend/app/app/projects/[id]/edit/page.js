import Link from "next/link";

export const metadata = { title: "Edit Project" };

export default async function ProjectEditPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Edit Project</h1>
      <p>Update your project details below: title, project type, description, screenshot, demo URL, code URL, README URL (plus a JOURNAL.md URL for hardware projects) and the Hackatime projects that track its time. Each URL is checked as you type, and you can bypass a failed check.</p>

      <button type="button">Upload screenshot</button>
      <button type="button">Bypass link check</button>
      <button type="button">Save changes</button>

      <Link href={`/app/projects/${id}`}>Back</Link>
    </main>
  );
}
