import Link from "next/link";

export const metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <main>
      <h1>Projects</h1>
      <p>Your projects, each with its description, Hackatime hours tracked (or a &quot;Not linked to hackatime&quot; warning), approved hours and submission status: unsubmitted, pending, approved or rejected.</p>

      <Link href="/app/projects/new">Create project</Link>

      <h2>For each project</h2>
      <button type="button">Open project</button>

      <Link href="/app">Back</Link>
    </main>
  );
}
