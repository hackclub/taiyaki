import Link from "next/link";

export const metadata = { title: "Refer Your Friends" };

export default function ReferPage() {
  return (
    <main>
      <h1>Refer Your Friends</h1>
      <p>Share your referral link with your friends. Refer 3 friends who complete onboarding to get an exclusive sticker sheet, and earn tickets for a chance to win a Nintendo Switch Lite when friends verify their IDs through Hack Club Auth.</p>

      <button type="button">Copy</button>

      <h2>Your Referrals</h2>
      <p>Everyone who signed up with your link, with their Slack ID and whether they&apos;ve onboarded or are still pending.</p>

      <Link href="/app">Back</Link>
    </main>
  );
}
