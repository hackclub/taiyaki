import Link from "next/link";

export default function AppLayout({ children }) {
  return (
    <>
      <nav>
        <ul>
          <li><Link href="/home">Home</Link></li>
          <li><Link href="/review">Review</Link></li>
          <li><Link href="/fraud-review">Fraud Gallery</Link></li>
          <li><Link href="/projects">Projects</Link></li>
          <li><Link href="/users">Users</Link></li>
          <li><Link href="/shop">Shop</Link></li>
          <li><Link href="/giftcodes">Gift Codes</Link></li>
          <li><Link href="/transactions">Transactions</Link></li>
          <li><Link href="/reviewer-payouts">Reviewer Payouts</Link></li>
          <li><Link href="/events">Events</Link></li>
          <li><Link href="/community-events">Community Events</Link></li>
          <li><Link href="/announcements">Announcements</Link></li>
          <li><Link href="/settings">Org Settings</Link></li>
          <li><Link href="/manage-admins">Manage Admins</Link></li>
          <li><Link href="/import">Import/Export CSV</Link></li>
          <li><button type="button">Sign out</button></li>
        </ul>
      </nav>

      {children}
    </>
  );
}
