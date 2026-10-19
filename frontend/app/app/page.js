import Link from "next/link";

export const metadata = { title: "Home" };

export default function HomePage() {
  return (
    <main>
      <h1>Home</h1>
      <p>The signed-in dashboard: a sideways-scrolling row of cards linking to every part of Horizons, with your streak, your pinned event&apos;s hour progress and upcoming community events.</p>

      <h2>Streaks leaderboard</h2>
      <p>The top coding streaks and how many more minutes you need to code today to keep yours. Display only.</p>

      <h2>Upcoming community events</h2>
      <p>See what&apos;s coming up in the community! Upcoming and live community events, hidden entirely when there are none. While a huddle is live in the #horizons Slack channel, a join card shows here (or a dismissible notice in the header when this column is hidden).</p>
      <Link href="/app/community">Community events</Link>
      <a href="https://hackclub.enterprise.slack.com/archives/C0AGKQ6K476">Join huddle</a>
      <button type="button">Dismiss huddle notice</button>

      <h2>For each community event</h2>
      <button type="button">Open event</button>
      <button type="button">Join now</button>

      <h2>Projects</h2>
      <p>Create projects, track your progress, and submit them for review! Shows a slideshow of your project screenshots and how many people are coding today.</p>
      <Link href="/app/projects">Projects</Link>

      <h2>Guides</h2>
      <p>Learn to build stuff with our guides!</p>
      <a href="https://guides.horizons.hackclub.com">Guides</a>

      <h2>Pinned event</h2>
      <p>Track your progress for your pinned event! Shows approved, completed and pending hours against the event&apos;s hour target, and prompts you to buy a ticket once you qualify.</p>
      <Link href="/app/events">View events</Link>

      <h2>Slack</h2>
      <p>Chat with other Horizons hackers in #horizons!</p>
      <a href="https://hackclub.enterprise.slack.com/archives/C0AGKQ6K476">Slack</a>

      <h2>Shop</h2>
      <p>Spend your approved hours on rewards!</p>
      <Link href="/app/shop">Shop</Link>

      <h2>FAQ</h2>
      <p>Got questions? Find answers here.</p>
      <Link href="/faq?from=app">FAQ</Link>

      <h2>Admin</h2>
      <p>Manage Horizons. Only shown to admins, reviewers and event viewers.</p>
      <a href="/admin">Admin</a>
    </main>
  );
}
