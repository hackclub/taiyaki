import Link from "next/link";

export const metadata = { title: "Submit Project" };

export default async function ShipFinishPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Submit Project</h1>
      <p>Ready to submit? Hit submit to submit your project. You won&apos;t be able to make any changes until your project is reviewed, and you can resubmit once it has been.</p>

      <Link href={`/app/projects/${id}/ship/integrity`}>Back</Link>
      <button type="button">Submit</button>

      <Link href={`/app/projects/${id}`}>Back to project</Link>
    </main>
  );
}
