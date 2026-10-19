import Link from "next/link";

export const metadata = { title: "Ready to Submit?" };

export default async function ShipProjectPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Ready to Submit?</h1>
      <p>Fill out this information and make sure it looks correct: title, project type, description (note what changed if this is a resubmission), screenshot, demo URL, code URL, README URL, a JOURNAL.md URL for hardware projects, and linked Hackatime projects. Every field is required. Notices appear if this updates an already approved project or one submitted to another YSWS.</p>

      <button type="button">Upload screenshot</button>
      <button type="button">Bypass link check</button>

      <Link href={`/app/projects/${id}/ship/presubmit`}>Back</Link>
      <button type="button">Next</button>

      <Link href={`/app/projects/${id}`}>Back to project</Link>
    </main>
  );
}
