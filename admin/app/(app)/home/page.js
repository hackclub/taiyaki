import Link from "next/link";

export const metadata = { title: "Home" };

export default function HomePage() {
  return (
    <main>
      <h1>Home</h1>
      <p>The Horizons program dashboard: user, DAU, signup, project and hours statistics split across tabs, served from a short-lived backend cache. Stats load for admins and event viewers; the Review Stats link is shown to admins and reviewers.</p>

      <Link href="/review/stats">Review Stats</Link>
      <button type="button">Retry</button>

      <button type="button">Users</button>
      <button type="button">DAU</button>
      <button type="button">Signups</button>
      <button type="button">Projects</button>
      <button type="button">Hours</button>

      <h2>Users</h2>
      <p>A 12-stage user funnel (from total users through Hackatime linking, submissions, approved hours and tickets to 60+ approved hours) filterable by event, plus user growth cards (total, new in 7 and 30 days, 7-day growth %) and a 30-day new users chart.</p>

      <h2>DAU</h2>
      <p>Daily active user cards (yesterday, 7- and 30-day averages, 7-day growth %), 30-day charts for DAU, daily hours logged and daily submissions logged, and a DAU by event table.</p>
      <button type="button">Highest</button>
      <button type="button">Date</button>

      <h2>Signups</h2>
      <p>Total signups with a 30-day chart, signups by event, a qualification funnel by event (approved hours only or approved + pending), a world map of signup origins and event host countries (filterable by event, with map data warnings), a participation by country breakdown (event filter, toggleable columns and pie metric), referral sources (UTM) and tickets bought by event.</p>
      <button type="button">Highest</button>
      <button type="button">Date</button>
      <button type="button">Signups</button>
      <button type="button">Could Buy Tickets</button>
      <button type="button">Can Buy Tickets</button>
      <button type="button">Bought Tickets</button>
      <button type="button">Copy</button>

      <h2>Projects</h2>
      <p>Hackatime linkage counts: total projects and how many have or don&apos;t have a Hackatime project linked.</p>

      <h2>Hours</h2>
      <p>Tracked, un-submitted, submitted, in-review, approved (with weighted grants) and rejected hour totals, a project distribution by hours chart (unshipped, shipped or approved) and a user distribution by hours chart (tracked, submitted, submitted excluding rejected or approved, filterable by event).</p>

      <button type="button">Refresh stats</button>
    </main>
  );
}
