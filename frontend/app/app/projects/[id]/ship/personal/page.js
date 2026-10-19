import Link from "next/link";

export const metadata = { title: "Missing Personal Info" };

export default async function ShipPersonalPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Missing Personal Info</h1>
      <p>Shown when Hack Club Auth is missing your mailing address (for records, statistics and shipping prizes) and/or ID verification (to keep adults out of Horizons; Horizons never sees your ID). Set these up at HCA, then hit Re-auth. Skipped automatically if you already have an address.</p>

      <a href="https://auth.hackclub.com/verifications/document">HCA</a>
      <a href="https://auth.hackclub.com/">Set this up at HCA.</a>

      <Link href={`/app/projects/${id}/ship/project`}>Back</Link>
      <button type="button">Re-auth</button>
    </main>
  );
}
