import Link from "next/link";

export const metadata = { title: "FAQ" };

export default function FaqPage() {
  return (
    <main>
      <h1>FAQ</h1>
      <p>Frequently asked questions about Horizons, the series of Hack Club hackathons around the world, with questions you can link to directly.</p>

      <Link href="/">Back</Link>
    </main>
  );
}
