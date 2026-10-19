import Link from "next/link";

export const metadata = { title: "Hackatime Integrity Agreement" };

export default async function ShipIntegrityPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Hackatime Integrity Agreement</h1>
      <p>Don&apos;t cheat the time tracking system: no bots, no fake key presses, no UI manipulation, or you&apos;ll be banned from Hackatime and other participating YSWS, events and programs. By submitting your project to Horizons, you agree to the Hackatime Integrity Agreement.</p>

      <Link href={`/app/projects/${id}/ship/project`}>Back</Link>
      <Link href={`/app/projects/${id}/ship/finish`}>Agree to terms</Link>
    </main>
  );
}
