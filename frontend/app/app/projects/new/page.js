import Link from "next/link";

export const metadata = { title: "Create New Project" };

export default function NewProjectPage() {
  return (
    <main>
      <h1>Create New Project</h1>
      <p>Start a new project by giving it a title, project type, description and screenshot, then linking it to Hackatime.</p>

      <button type="button">Upload screenshot</button>
      <button type="button">Link Hackatime</button>
      <button type="button">Create project</button>

      <Link href="/app/projects">Back</Link>
    </main>
  );
}
