import Link from "next/link";

export const metadata = { title: "Project" };

export default async function ProjectPage({ params }) {
  const { id } = await params;

  return (
    <main>
      <h1>Project</h1>
      <p>One of your projects: screenshot, title, description, Hackatime hours tracked (plus submitted or approved hours) and its linked Hackatime projects. Until Hackatime projects are linked the only action is linking them; editing and shipping are locked while a submission is pending, and shipping needs 3 tracked hours (3 more than the last approved submission to re-ship; hardware is exempt).</p>

      <Link href={`/app/projects/${id}/hackatime`}>Link Hackatime projects</Link>
      <Link href={`/app/projects/${id}/edit`}>Edit project</Link>
      <Link href={`/app/projects/${id}/ship/presubmit`}>Ship</Link>
      <button type="button">Refresh tracked hours</button>
      <button type="button">Delete project</button>
      <a href="https://guides.horizons.hackclub.com/guides/shipping-guide/">Shipping guide</a>
      <a href="https://hackatime.hackclub.com/my/wakatime_setup">Make sure to set up hackatime!</a>

      <h2>Submission Tracking</h2>
      <p>Shown once the project has been shipped: a progress bar from Submitted to Under Review (or Verifying Hours / Rejected) to Approved (or Permanently Rejected), the reviewer&apos;s feedback, the submitted repo and demo links, and the submission date.</p>
      <button type="button">Read more</button>
      <a href="https://hackclub.enterprise.slack.com/archives/C0AFLAUT58A">Questions about your review? Ask in #horizons-help</a>
      <button type="button">Repo</button>
      <button type="button">Demo</button>

      <h2>Reviewer Feedback</h2>
      <p>Popup with the full reviewer feedback.</p>
      <button type="button">Close</button>

      <h2>Delete Project?</h2>
      <p>Confirmation popup. Delete is only offered when the project has never been submitted and isn&apos;t your only project.</p>
      <button type="button">Cancel</button>
      <button type="button">Delete</button>

      <Link href="/app/projects">Back</Link>
    </main>
  );
}
