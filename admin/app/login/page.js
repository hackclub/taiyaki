export const metadata = { title: "Admin Login" };

export default function LoginPage() {
  return (
    <main>
      <h1>Admin Login</h1>
      <p>Sign in to the Horizons reviewer &amp; admin dashboard with your Hack Club account. Only accounts with an admin, reviewer or event viewer role get in, and you land back on the page you were trying to open (or Home).</p>

      <button type="button">Sign in with Hack Club</button>

      <h2>No access</h2>
      <p>Shown when you are signed in with an account that doesn&apos;t have reviewer or admin access.</p>
      <button type="button">Sign in with a different account</button>
      <a href="/">Go to Horizons</a>
    </main>
  );
}
