import { NextResponse } from "next/server";
import { alreadySynced, inviteToChannels, rememberSynced, slack, taiyakiChannels } from "../../slack";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clip = (v, n = 500) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function POST(request) {
  const { AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TABLE } = process.env;
  if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_TABLE) {
    console.error("RSVP: missing AIRTABLE_TOKEN / AIRTABLE_BASE_ID / AIRTABLE_TABLE");
    return NextResponse.json({ error: "not_configured" }, { status: 500 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  // honeypot: real people never fill this in; pretend success for bots
  if (clip(body.website)) return NextResponse.json({ ok: true });

  const email = clip(body.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "invalid_email" }, { status: 400 });
  }

  const fields = {
    Email: email,
    Source: clip(body.source) || "direct",
    Medium: clip(body.medium),
    Campaign: clip(body.campaign),
    Referrer: clip(body.referrer),
    "Landing URL": clip(body.landing, 1000),
  };

  const tableUrl = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE)}`;
  const auth = { Authorization: `Bearer ${AIRTABLE_TOKEN}` };

  // one RSVP per email (needs data.records:read on the token; if the lookup
  // fails we still take the RSVP rather than turn people away)
  const formula = `LOWER(TRIM({Email}))='${email.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  const existing = await fetch(
    `${tableUrl}?maxRecords=1&fields%5B%5D=Email&filterByFormula=${encodeURIComponent(formula)}`,
    { headers: auth }
  );
  if (!existing.ok) {
    console.error("RSVP: Airtable lookup error", existing.status, await existing.text());
  } else if ((await existing.json()).records?.length) {
    return NextResponse.json({ error: "already_rsvped" }, { status: 409 });
  }

  const res = await fetch(tableUrl, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ records: [{ fields }], typecast: true }),
  });

  if (!res.ok) {
    console.error("RSVP: Airtable error", res.status, await res.text());
    return NextResponse.json({ error: "airtable_failed" }, { status: 502 });
  }

  // best effort: the RSVP is saved either way
  const slack = await addToSlack(email).catch((err) => {
    console.error("RSVP: Slack error", err);
    return "error";
  });
  return NextResponse.json({ ok: true, slack });
}

// Adds an existing Hack Club Slack member (matched by email) to the Taiyaki
// channels. Returns "joined" | "not_in_slack" | "skipped" | "error".
async function addToSlack(email) {
  const channels = taiyakiChannels();
  if (!process.env.SLACK_BOT_TOKEN || !channels.length) return "skipped";

  const lookup = await slack("users.lookupByEmail", { email });
  if (!lookup.ok) {
    if (lookup.error === "users_not_found") return "not_in_slack";
    throw new Error(`users.lookupByEmail: ${lookup.error}`);
  }
  const { id, name } = lookup.user;
  const known = await alreadySynced(id).catch(() => true); // can't tell: don't write a duplicate
  if (!known) await rememberSynced(id, name, "rsvp");
  return (await inviteToChannels(id, channels)) ? "joined" : "error";
}
