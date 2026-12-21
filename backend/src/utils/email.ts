/** Emails are stored and compared trimmed and lowercase, in the DB and Airtable. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
