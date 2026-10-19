import Link from "next/link";

export const metadata = { title: "Crux FAQ" };

export default function CruxFaqPage() {
  return (
    <main>
      <h1>Crux FAQ</h1>
      <p>Frequently asked questions for Horizons Crux, the Horizons event in Australia, with questions you can link to directly.</p>

      <Link href="/">Back</Link>
    </main>
  );
}
