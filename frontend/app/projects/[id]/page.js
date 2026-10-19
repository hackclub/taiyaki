import Link from "next/link";

export const metadata = { title: "Public Project" };

export default async function PublicProjectPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Public Project</h1>
      <p>Public, shareable view of a project that anyone can open: screenshot, title, project type, author, description and links to its demo, repo, README and journal. Signed-in reviewers and admins also get a shortcut into the review tool.</p>

      <button type="button">Demo</button>
      <button type="button">Repo</button>
      <button type="button">README</button>
      <button type="button">Journal</button>
      <a href={`/admin/review/${id}`}>Show in review</a>

      <Link href="/">Back</Link>
    </main>
  );
}
