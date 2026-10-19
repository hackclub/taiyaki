import Link from "next/link";

export const metadata = { title: "Pinned Event" };

export default function EventsPage() {
  return (
    <main>
      <h1>Pinned Event</h1>
      <p>Your pinned event&apos;s name, location and dates, your approved hours against its hour target and how many hours you have available to spend. From here you buy a ticket, view travel stipends, browse the event shop or change events. If you haven&apos;t pinned an event you&apos;re sent to explore events.</p>

      <a href="https://hack.club/horizons-parents-guide">Horizons Parents Guide</a>
      <a href="https://nexus.hackclub.com">Theme announcement</a>
      <a href="https://forms.hackclub.com/nexus-need-based">Need-based stipends</a>

      <button type="button">Buy ticket</button>
      <Link href="/app/events/shop/1?from=events">Travel stipends</Link>
      <Link href="/app/events/shop">Event shop</Link>
      <Link href="/app/events/explore">Change event</Link>

      <h2>Confirm Ticket Purchase</h2>
      <p>Opened by Buy ticket: read the rules for getting an invite, then type the confirmation phrase exactly to enable the purchase.</p>
      <button type="button">Cancel</button>
      <button type="button">Purchase</button>

      <Link href="/app">Back</Link>
    </main>
  );
}
