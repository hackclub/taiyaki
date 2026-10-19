import Link from "next/link";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <Link href="/projects">Projects</Link>

      <h1>Project</h1>
      <p>Viewer and editor for one project: project-level details on the left, the selected submission&apos;s snapshot, verdict and Joe fraud result in the middle, and an activity timeline on the right. Admin-only; most inline edit pencils are superadmin-only, while admins can edit approved hours and verdicts.</p>

      <h2>Toolkit</h2>
      <p>Quick links out to the project&apos;s demo, repo, Airlock, README, journal, Joe and Introspect (prefilled with this submission), the user-facing project page and the review dash.</p>
      <button type="button">Demo</button>
      <button type="button">Repo</button>
      <button type="button">Airlock</button>
      <button type="button">README</button>
      <button type="button">Journal</button>
      <button type="button">Joe</button>
      <button type="button">Introspect</button>
      <a href={`/app/projects/${id}`}>Horizons</a>
      <Link href={`/review/${id}`}>Review Dash</Link>

      <h2>Title, type and flags</h2>
      <p>Title, type, Locked / Perm-rejected / Fraud (Joe) / Sus tags, description and created/updated dates. Superadmins can edit the title and type, and lock the project or permanently reject it.</p>
      <button type="button">Edit title &amp; type</button>
      <button type="button">Edit lock &amp; perm-reject flags</button>

      <h2>Hours</h2>
      <p>Hours tracked on Hackatime now, plus the approved total (or pending hours). Admins can edit the latest submission&apos;s approved hours.</p>
      <button type="button">Edit approved hours for the latest submission</button>
      <button type="button">Recalculate Hackatime Hours</button>

      <h2>User</h2>
      <p>The owner&apos;s name, fraud badge, click-to-copy email, Slack ID and Hackatime account, custom Hackatime start date warning, a collapsible birthday/address and the sus flag.</p>
      <button type="button">View user</button>
      <button type="button">Copy email</button>
      <button type="button">Copy Slack ID</button>
      <button type="button">Slack</button>
      <button type="button">Copy Hackatime account</button>
      <button type="button">Open in Joe</button>
      <button type="button">View Birthday/Address</button>
      <button type="button">Mark as sus</button>

      <h2>Project Details</h2>
      <p>Labeled demo, repo, README, journal and screenshot URLs. Superadmins can edit the description and every URL.</p>
      <button type="button">Edit description &amp; links</button>

      <h2>Linked Hackatime Projects</h2>
      <p>The Hackatime projects counted toward this project. Superadmins can tick projects from the owner&apos;s Hackatime account (with post-start-date hours), remove them, or add one by name.</p>
      <button type="button">Edit linked Hackatime projects</button>
      <button type="button">Refresh</button>
      <button type="button">Remove</button>
      <button type="button">Add</button>

      <h2>Notes</h2>
      <p>User notes and project notes shared with the review dash, plus the internal perm-reject note (only shown when it has content or the project is perm-rejected; superadmin-editable).</p>
      <button type="button">Edit user notes</button>
      <button type="button">Edit project notes</button>
      <button type="button">Edit perm-reject note</button>
      <button type="button">Save</button>
      <button type="button">Cancel</button>

      <h2>Danger zone</h2>
      <button type="button">Danger zone</button>
      <button type="button">Unlock project</button>
      <button type="button">Reset Joe &amp; requeue</button>
      <button type="button">Delete project</button>

      <h2>Submissions</h2>
      <p>A newest-to-oldest strip of submissions with their status and the days between them; picking one shows its snapshot: Hackatime hours at submit, approved hours, change vs the prior approval, screenshot, description and URLs at submit. Superadmins can edit the snapshot data.</p>
      <button type="button">Submission #1</button>
      <button type="button">Edit submission data</button>

      <h2>Verdict</h2>
      <p>The selected submission&apos;s status, approved hours, reviewer feedback, the project&apos;s internal hours justification and Airtable sync status. Admins can change the verdict, approved hours and feedback, perm-reject, optionally email the user, and (superadmins) delete the Airtable record or edit the hours justification.</p>
      <button type="button">Edit verdict, reviewer feedback &amp; hours justification</button>
      <button type="button">Save verdict</button>
      <button type="button">Open in Airtable</button>

      <h2>Fraud review (Joe)</h2>
      <p>Joe&apos;s trust score, pass / fail / pending state and justification.</p>
      <button type="button">Open in Joe</button>

      <h2>Timeline</h2>
      <p>Every project event (created, submitted, resubmitted, updated, admin reviewed or updated) with its actor, relative time and details.</p>
      <button type="button">Show timeline</button>
      <button type="button">Pin open</button>
      <button type="button">Collapse timeline</button>
    </main>
  );
}
