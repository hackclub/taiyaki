import Link from "next/link";

export const metadata = { title: "Arcana FAQ" };

export default function ArcanaFaqPage() {
  return (
    <main>
      <h1>Arcana FAQ</h1>
      <p>Frequently asked questions for Horizons Arcana, the Horizons event in Singapore, with questions you can link to directly.</p>

      <Link href="/">Back</Link>
    </main>
  );
}
