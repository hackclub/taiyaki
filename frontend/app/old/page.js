import Link from "next/link";

export const metadata = { title: "Old Landing Page" };

export default function OldLandingPage() {
  return (
    <main>
      <h1>Old Landing Page</h1>
      <p>The previous landing page: a splash screen with the Horizons logo and &quot;High school flagship hackathons across the world&quot;, then a menu to join with your email or find out what Horizons is. Signed-in visitors are sent straight to the app.</p>

      <button type="button">Click or press enter</button>
      <button type="button">Disable animations</button>

      <h2>Menu</h2>
      <p>Join now to start working on your projects (enter your email and sign up), or learn more about the event.</p>
      <button type="button">Sign up</button>
      <Link href="/faq">What&apos;s Horizons?</Link>
      <button type="button">Back</button>
    </main>
  );
}
