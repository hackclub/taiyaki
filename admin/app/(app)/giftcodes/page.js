export const metadata = { title: "Gift Codes" };

export default function GiftCodesPage() {
  return (
    <main>
      <h1>Gift Codes</h1>
      <p>Lists every gift code sent so far with its date, recipient email and name, code, item and status (Claimed / Sent / Pending). Admin-only.</p>

      <button type="button">Refresh</button>

      <h2>Send Gift Code Emails</h2>
      <p>Email a unique gift code to a list of addresses (one per line, or comma/semicolon separated) with an item description, an image URL (previewed) and a Fillout form URL that gets first_name, last_name, email and lfd_rec appended; per-email send results are shown afterwards.</p>
      <button type="button">Send Gift Code Emails</button>
      <button type="button">Clear Form</button>
    </main>
  );
}
