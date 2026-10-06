import { Judson } from "next/font/google";
import "./globals.css";

const judson = Judson({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-judson",
  display: "swap",
});

export const metadata = {
  title: "Taiyaki — Hack Club",
  description:
    "Gamedev for sixty hours & we'll take ya to Tokyo. For teens 13-18 that wanna build, break, & make.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={judson.variable}>
      <body>{children}</body>
    </html>
  );
}
