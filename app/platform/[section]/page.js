import Link from "next/link";
import { notFound } from "next/navigation";
import Nav from "../Nav";

const SECTIONS = ["shop", "ship", "projects"];

export function generateStaticParams() {
  return SECTIONS.map((section) => ({ section }));
}

export default async function Section({ params }) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();

  return (
    <main className="scene">
      <header className="greeting">
        <p className="hi">
          <Link href="/platform">&larr; back</Link>
        </p>
        <h1 className="name">{section}</h1>
      </header>
      <p className="soon">coming soon :)</p>
      <Nav balance={0} />
    </main>
  );
}
