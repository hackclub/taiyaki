import Link from "next/link";

export const metadata = { title: "Europa FAQ" };

export default function EuropaFaqPage() {
  return (
    <main>
      <h1>Europa FAQ</h1>
      <p>Frequently asked questions for Horizons Europa, the Horizons event in Central Europe, with questions you can link to directly.</p>

      <Link href="/">Back</Link>
    </main>
  );
}
