export const metadata = {
  title: {
    default: "Horizons Admin | Hack Club",
    template: "%s | Horizons Admin",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
