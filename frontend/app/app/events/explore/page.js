import Link from "next/link";

export const metadata = { title: "Explore Events" };

export default function ExploreEventsPage() {
  return (
    <main>
      <h1>Explore Events</h1>
      <p>Every Horizons event with its logo, dates and description. Pin the event you want to work towards, or unpin your current one.</p>

      <h2>For each event</h2>
      <button type="button">Pin</button>
      <button type="button">Unpin</button>

      <Link href="/app/events">Back</Link>
    </main>
  );
}
