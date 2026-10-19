import Link from "next/link";

export const metadata = { title: "Review Project" };

export default async function ReviewProjectPage({ params }) {
  const { projectId } = await params;

  return (
    <main>
      <h1>Review Project</h1>
      <p>Where a reviewer works through one project&apos;s latest pending submission (or a past or fraud-rejected one): user and hours info on the left, README / demo / project card / timelapses / verdict tabs in the middle, and GitHub stats plus the review checklist on the right. Available to reviewers and admins; opening it claims the submission so two reviewers don&apos;t review it at once.</p>

      <Link href="/review">Gallery</Link>
      <Link href="/review/stats">Stats</Link>
      <button type="button">Previous</button>
      <button type="button">Skip</button>

      <h2>Not in the review system</h2>
      <p>Shown when the project has no pending submission, past review or fraud rejection.</p>
      <Link href="/review">Back to Gallery</Link>

      <h2>This project is fraud</h2>
      <p>Shown instead of the review UI when fraud review flagged the project; no review is needed and the user still sees it as pending.</p>
      <button type="button">Click to hear the verdict</button>
      <Link href="/review">Back to Gallery</Link>
      <button type="button">View project anyway</button>

      <h2>Already being reviewed</h2>
      <p>Shown when another reviewer holds the claim, with who opened it and when they were last active. Read-only mode lets you look without editing notes, the checklist or the verdict.</p>
      <Link href="/review">Back to Queue</Link>
      <button type="button">View Read-Only</button>
      <button type="button">Take Over</button>

      <h2>User info</h2>
      <p>The submitter&apos;s display name, fraud status, shop balance, Joe trust score and justification, submitted hours, age, country and any custom Hackatime start date, plus links out to the project&apos;s tools (Joe and the admin project page are admin-only).</p>
      <button type="button">DM on Slack</button>
      <button type="button">Copy Slack ID</button>
      <button type="button">Code</button>
      <button type="button">Demo</button>
      <button type="button">README</button>
      <button type="button">Airlock</button>
      <button type="button">Introspect</button>
      <button type="button">Joe</button>
      <Link href={`/projects/${projectId}`}>Projects</Link>

      <h2>Hours Breakdown</h2>
      <p>AI vs non-AI Hackatime hours and per-project hours, either for this ship (up to the submission date) or overall.</p>
      <button type="button">Hours Breakdown</button>
      <button type="button">This ship</button>
      <button type="button">Overall</button>

      <h2>Notes</h2>
      <p>Project notes and user notes shared with the admin project page.</p>
      <button type="button">Expand notes</button>
      <button type="button">Save</button>

      <h2>Other YSWS Submissions</h2>
      <p>Other YSWS programs this code URL was submitted to, from Manifest, with ship status, dates and hours.</p>

      <h2>Submissions</h2>
      <p>Shown when the project has more than one submission; pick one to review it instead of the latest.</p>
      <button type="button">Latest</button>

      <h2>Review History</h2>
      <p>Submitted, re-submitted, approved (with hour overrides and justification), changes needed, sent to second review and returned to queue events.</p>

      <h2>Tabs</h2>
      <button type="button">Readme</button>
      <button type="button">Demo</button>
      <button type="button">Project Card</button>
      <button type="button">Timelapses</button>
      <button type="button">Verdict</button>

      <h2>Readme</h2>
      <p>The repo&apos;s README rendered from Markdown.</p>

      <h2>Demo</h2>
      <p>The demo in a sandboxed frame (YouTube links are embedded); demos that block framing get an open-in-new-tab prompt instead.</p>
      <button type="button">Load demo</button>
      <button type="button">Open in new tab</button>

      <h2>Project Card</h2>
      <p>The screenshot, title, type, description and demo / code / README links as the user submitted them.</p>

      <h2>Timelapses</h2>
      <p>Lapse timelapses recorded against the project&apos;s linked Hackatime projects, with duration and date.</p>
      <button type="button">Play timelapse</button>

      <h2>Verdict</h2>
      <p>Choose between requesting changes, approving and sending to second review. Flipping an already approved or rejected submission is superadmin-only, and escalated submissions only accept verdicts from admins.</p>
      <button type="button">Changes Needed</button>
      <button type="button">Approve</button>
      <button type="button">Second Review</button>

      <h2>Approve Project</h2>
      <p>Approved hours (defaulting to standard hours plus a third of AI-coding hours, never below a previous approval), a ship justification guide and box (internal, synced to Airtable), a comment for the user and an email notification toggle.</p>
      <button type="button">Make adjustments</button>
      <button type="button">Lock</button>
      <button type="button">Reset</button>
      <button type="button">Use live breakdown</button>
      <button type="button">Hide details</button>
      <button type="button">Preview Slack</button>
      <button type="button">Save Draft</button>
      <button type="button">Submit Approval</button>

      <h2>Request Changes</h2>
      <p>What needs to change (shown to the user), an email notification toggle, and an optional permanent reject with an admin-only internal note.</p>
      <button type="button">Preview Slack</button>
      <button type="button">Save Draft</button>
      <button type="button">Request Changes</button>
      <button type="button">Permanently Reject</button>
      <button type="button">Override → Reject + Delete Airtable</button>

      <h2>Second Review</h2>
      <p>Send a pending, unreviewed submission to the admin-only second review queue with a required note; admins can return an escalated submission to the reviewer queue.</p>
      <button type="button">Send to Second Review</button>
      <button type="button">Return to Reviewer Queue</button>

      <h2>GitHub</h2>
      <p>The repo&apos;s stars, forks, open issues, pull requests, language, license, created and pushed dates, and its commit list with additions, deletions and gaps between commits.</p>
      <button type="button">Open repo</button>
      <button type="button">Open commit</button>

      <h2>Review Checklist</h2>
      <p>Seven checks saved per submission: README with setup instructions, playable URL works without building, public repo, original code, incremental commits, hours proportional to scope, and an accurate screenshot.</p>
      <button type="button">Toggle checklist item</button>
    </main>
  );
}
