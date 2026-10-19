import Link from "next/link";
import { redirect } from "next/navigation";

export const metadata = { title: "Event" };

const faqLinks = { sol: "/faq-sol", crux: "/crux-faq", arcana: "/arcana-faq" };

export default async function EventPage({ params }) {
  const { eventname } = await params;

  if (eventname === "nexus") {
    redirect("https://nexus.hackclub.com");
  }

  return (
    <main>
      <h1>Horizons Event</h1>
      <p>Landing page for a single Horizons event (e.g. /equinox, /arcana): a splash screen with the event&apos;s logo, headline and stripes, then a menu to join with your email or learn more about the event. Signed-in visitors are sent straight to the app.</p>

      <button type="button">Click or press enter</button>
      <button type="button">Disable animations</button>

      <h2>Menu</h2>
      <p>Join now to start working on your projects (enter your email and sign up), or learn more about the event.</p>
      <button type="button">Sign up</button>
      <Link href={faqLinks[eventname] ?? "/faq"}>What&apos;s this?</Link>
      <button type="button">Back</button>
    </main>
  );
}
