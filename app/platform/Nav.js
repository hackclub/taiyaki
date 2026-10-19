import Link from "next/link";

const icon = { width: 28, height: 28, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };

const ShopIcon = () => (
  <svg {...icon}><path d="M2 4h3l2.5 11h11L21 7H6.5" /><circle cx="9" cy="19.5" r="1.5" /><circle cx="17" cy="19.5" r="1.5" /></svg>
);
const ShipIcon = () => (
  <svg {...icon}><path d="M12 3c3 2 4.5 5.5 4 10l-4 3-4-3c-.5-4.5 1-8 4-10z" /><circle cx="12" cy="9.5" r="1.5" /><path d="M8 13l-3 3 1 3 3-2M16 13l3 3-1 3-3-2" /></svg>
);
const ProjectsIcon = () => (
  <svg {...icon}><path d="M3 5c3-1 6-1 9 1.5C15 4 18 4 21 5v14c-3-1-6-1-9 1.5C9 18 6 18 3 19z" /><path d="M12 6.5v14" /></svg>
);
export const FishIcon = () => (
  <svg {...icon} viewBox="0 0 28 24"><path d="M3 12c2.5-5 8-7 13-5.5 2.5.8 4.5 2.5 6 4.5l3-3v12l-3-3c-1.5 2-3.5 3.7-6 4.5C11 23 5.5 21 3 16z" /><circle cx="9" cy="11" r="1" fill="currentColor" /><path d="M13 9.5q2 2.5 0 5M16 9.5q2 2.5 0 5" /></svg>
);

const LINKS = [
  { href: "/platform/shop", label: "shop", Icon: ShopIcon },
  { href: "/platform/ship", label: "ship", Icon: ShipIcon },
  { href: "/platform/projects", label: "projects", Icon: ProjectsIcon },
];

export default function Nav({ balance }) {
  return (
    <nav className="nav" aria-label="Platform">
      <ul>
        {LINKS.map(({ href, label, Icon }) => (
          <li key={href}>
            <Link href={href}>
              <Icon />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="balance" title="your taiyaki">
        <FishIcon />
        <span>{balance}</span>
        <span className="sr-only"> taiyaki</span>
      </p>
    </nav>
  );
}
