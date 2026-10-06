import { NextResponse } from "next/server";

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

  const res = await fetch(
    `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(AIRTABLE_TABLE)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AIRTABLE_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ records: [{ fields }], typecast: true }),
    }
  );

  if (!res.ok) {
    console.error("RSVP: Airtable error", res.status, await res.text());
    return NextResponse.json({ error: "airtable_failed" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
