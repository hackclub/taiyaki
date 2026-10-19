import Link from "next/link";

export const metadata = { title: "Review Settings" };

export default function ReviewSettingsPage() {
  return (
    <main>
      <Link href="/review">Back to review</Link>

      <h1>Review Settings</h1>
      <p>Per-reviewer preferences for the review view, saved on this device. Available to reviewers and admins.</p>

      <h2>After approval / rejection</h2>
      <p>Choose what the review view does once you submit a verdict: go straight back to the project gallery, or stay on the project and show its card.</p>
      <button type="button">Return to the gallery</button>
      <button type="button">Stay on this submission</button>
    </main>
  );
}
