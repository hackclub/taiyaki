import Link from "next/link";

export const metadata = { title: "Link Hackatime" };

export default async function ProjectHackatimePage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Link Hackatime</h1>
      <p>Pick the Hackatime projects that track time for this project. Each Hackatime project shows its hours, with the total for your selection underneath.</p>

      <button type="button">Refresh Hackatime project list</button>

      <h2>For each Hackatime project</h2>
      <button type="button">Select</button>

      <button type="button">Link Hackatime</button>

      <Link href={`/app/projects/${id}`}>Back</Link>
    </main>
  );
}
