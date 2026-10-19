export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <main>
      <h1>Settings</h1>
      <p>Org-wide switches and maintenance jobs for Horizons. Admin-only; the whitelists, Airtable sync and Slack leaderboard post are superadmin-only.</p>

      <h2>Global Settings</h2>
      <p>Freeze submissions (whitelisted users can still submit), freeze all submissions (nobody can submit, whitelist ignored) and disable the shop (users can browse but not buy unless whitelisted), each showing when and by whom it was turned on.</p>
      <button type="button">Freeze Submissions</button>
      <button type="button">Freeze All Submissions</button>
      <button type="button">Disable Shop</button>

      <h2>Submission Whitelist</h2>
      <p>Superadmin-only: users who can still submit while submissions are frozen (but not during a total freeze). Add users by searching name or email or by Slack user ID.</p>
      <button type="button">Refresh</button>
      <button type="button">Add</button>
      <button type="button">Add by Slack ID</button>
      <button type="button">Remove</button>

      <h2>Shop Whitelist</h2>
      <p>Superadmin-only: users who can still purchase while the shop is disabled, managed the same way.</p>
      <button type="button">Refresh</button>
      <button type="button">Add</button>
      <button type="button">Add by Slack ID</button>
      <button type="button">Remove</button>

      <h2>Project Actions</h2>
      <p>Recalculates Hackatime hours for every project from the latest Hackatime data.</p>
      <button type="button">Recalculate all projects</button>

      <h2>Airtable Hours Sync</h2>
      <p>Superadmin-only: pushes approved, in-review and unsubmitted hours (plus chosen event) to Airtable for every user with a record. Also runs nightly; may take several minutes.</p>
      <button type="button">Sync hours to Airtable</button>

      <h2>Metrics Backfill</h2>
      <p>Populates historical stats-dashboard metrics for a number of past days, optionally overwriting existing days (DAU is 0 for backfilled dates).</p>
      <button type="button">Run Backfill</button>

      <h2>Streaks Backfill</h2>
      <p>Recomputes every user&apos;s streaks from Hackatime daily coding hours over a number of past days.</p>
      <button type="button">Run Streaks Backfill</button>

      <h2>Reviewer Leaderboard</h2>
      <p>Each reviewer&apos;s approved, rejected and total reviews and last review date. Superadmins can post yesterday&apos;s leaderboard to Slack.</p>
      <button type="button">Send to Slack now</button>
      <button type="button">Load Leaderboard</button>

      <h2>Priority Users (50+ approved hours)</h2>
      <p>Users with 50+ approved hours, with their email, approved hours, potential hours if approved and reason.</p>
      <button type="button">Load Priority Users</button>
    </main>
  );
}
