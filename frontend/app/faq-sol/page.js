import Link from "next/link";

export const metadata = { title: "Sol FAQ" };

export default function SolFaqPage() {
  return (
    <main>
      <h1>Sol FAQ</h1>
      <p>Frequently asked questions for Horizons Sol, the Horizons event in São Paulo, with questions you can link to directly.</p>

      <Link href="/">Back</Link>
    </main>
  );
}
