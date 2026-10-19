import { Patrick_Hand } from "next/font/google";
import "./platform.css";

const hand = Patrick_Hand({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-hand",
  display: "swap",
});

export const metadata = {
  title: "Taiyaki — Hack Club",
};

export default function PlatformLayout({ children }) {
  return <div className={`platform ${hand.variable}`}>{children}</div>;
}
