import Link from "next/link";

export default function LandingPage() {
  return (
    <main>
      <h1>Horizons</h1>
      <p>Landing page for Horizons, Hack Club&apos;s hackathons run by teenagers around the world: spend 30-35 hours hacking and shipping projects to earn a ticket to the hackathon of your choice. Sign up with your email (or log back in if you already have an account), then scroll for past hackathons, this summer&apos;s events and the FAQ.</p>

      <h2>Sign up now</h2>
      <p>Enter your email to sign up through Hack Club Auth. Returning users see Log back in instead.</p>
      <button type="button">Sign up</button>
      <Link href="/app">Log back in</Link>

      <h2>Hackathons we&apos;ve ran before...</h2>
      <p>Cards for previous Hack Club hackathons, each linking to its site; Shipwrecked, Apocalypse and Scrapyard also play a recap video in a popup.</p>
      <a href="https://shipwrecked.hackclub.com">Shipwrecked</a>
      <a href="https://apocalypse.hackclub.com">Apocalypse</a>
      <a href="https://scrapyard.hackclub.com">Scrapyard</a>
      <a href="https://flagship.campfire.hackclub.com">Campfire Flagship</a>
      <button type="button">Play video</button>
      <button type="button">Close video</button>

      <h2>This summer, we&apos;re running...</h2>
      <p>A carousel of this summer&apos;s events (name, dates, location and blurb) beside a globe that spins to the selected event; it auto-rotates until you pick one.</p>
      <button type="button">Select event</button>

      <h2>FAQ</h2>
      <p>Common questions that expand to show their answers.</p>
      <button type="button">Show answer</button>
      <Link href="/faq">See all</Link>

      <h2>Join us this summer!</h2>
      <p>A second sign up card at the bottom of the page.</p>
      <button type="button">Sign up</button>
      <Link href="/app">Log back in</Link>

      <h2>A project by Hack Club</h2>
      <p>With love from the Horizons team. Footer about Hack Club, a 501(c)(3) nonprofit and network of 60k+ technical high schoolers, with links to past programs and to Hack Club, Horizons and community pages.</p>
      <a href="https://summer.hackclub.com/">Summer of Making</a>
      <a href="https://github.com/hackclub/the-hacker-zephyr">World&apos;s longest hackathon on land</a>
      <a href="https://www.youtube.com/watch?v=QvCoISXfcE8">Canada&apos;s largest high school hackathon</a>
      <a href="https://hackclub.com/philosophy">Our Philosophy</a>
      <a href="https://hackclub.com/team">Team &amp; Board</a>
      <a href="https://hackclub.com/donate">Donate</a>
      <a href="mailto:press@hackclub.com">Press Inquiries</a>
      <Link href="/">Sign up now</Link>
      <Link href="/faq">FAQ</Link>
      <a href="https://guides.horizons.hackclub.com">Guides</a>
      <a href="https://hackclub.com/slack">Slack</a>
      <a href="https://jams.hackclub.com">Jams</a>
      <a href="https://workshops.hackclub.com">Workshops</a>
      <a href="https://hackclub.com/conduct">Code of Conduct</a>
    </main>
  );
}
