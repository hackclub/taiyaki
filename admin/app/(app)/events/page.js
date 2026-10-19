export const metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <main>
      <h1>Events</h1>
      <p>Lists every Horizons event with its logo, slug, description, a &quot;Tickets on sale&quot; badge and how many participants have pinned it, searchable by title or slug. Available to admins and event viewers.</p>

      <h2>For each event</h2>
      <button type="button">View/Edit Event</button>
    </main>
  );
}
