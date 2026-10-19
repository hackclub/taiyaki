export const metadata = {
  title: {
    default: "Horizons | Hack Club",
    template: "%s | Horizons",
  },
  description: "High school flagship hackathons across the world, brought to you by Hack Club.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
