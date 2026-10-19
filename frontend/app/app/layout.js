import Link from "next/link";

export default function AppLayout({ children }) {
  return (
    <>
      <nav>
        <ul>
          <li><button type="button">Hide username</button></li>
          <li><Link href="/app/refer">Refer a friend</Link></li>
          <li><button type="button">Music player</button></li>
          <li><button type="button">Announcements</button></li>
          <li><button type="button">Settings</button></li>
          <li><button type="button">Logout</button></li>
        </ul>
      </nav>

      {children}
    </>
  );
}
