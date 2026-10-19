import Link from "next/link";

export const metadata = { title: "Shipped Project Requirements" };

export default async function ShipPresubmitPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Shipped Project Requirements</h1>
      <p>Ready to submit? Every project must be fully shipped: tick each requirement (an experienceable link, an uploaded screenshot, a clear description, AI use declared in the README, and a README that isn&apos;t AI generated) to continue.</p>

      <Link href={`/app/projects/${id}/ship/project`}>Next</Link>

      <Link href={`/app/projects/${id}`}>Back</Link>
    </main>
  );
}
