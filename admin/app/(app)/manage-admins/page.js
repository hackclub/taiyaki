export const metadata = { title: "Manage Admins" };

export default function ManageAdminsPage() {
  return (
    <main>
      <h1>Manage Admins</h1>
      <p>Add, remove or change roles for users with elevated privileges; a user can hold several of the admin, reviewer and event viewer roles at once, and superadmin can&apos;t be assigned here. Superadmin-only.</p>

      <h2>Add User</h2>
      <p>Search regular users by name or email, then give a result its first elevated role.</p>
      <button type="button">Make Reviewer</button>
      <button type="button">Make Event Viewer</button>
      <button type="button">Make Admin</button>

      <h2>Elevated Users</h2>
      <p>Every elevated user grouped by role (Superadmins, Admins, Reviewers, Event Viewers), with name, user ID, email and role badges.</p>
      <button type="button">Refresh</button>

      <h2>For each non-superadmin user</h2>
      <p>Toggle each role on or off; removing every role demotes them back to a regular user.</p>
      <button type="button">Admin</button>
      <button type="button">Reviewer</button>
      <button type="button">Event viewer</button>
    </main>
  );
}
