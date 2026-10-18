import { createHmac, timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { alreadySynced, inviteToChannels, rememberSynced, slack, taiyakiChannels } from "../../../slack";

// Slack Events API endpoint. When someone joins a Taiyaki channel for the first
// time, add them to the rest. The bot remembers everyone it has synced (see
// app/slack.js), so anyone it's seen before, or anyone already in another
// Taiyaki channel, is left alone: leaving a channel sticks, and the joins our
// own invites cause don't loop.
// Needs SLACK_SIGNING_SECRET plus the bot scopes channels:read (groups:read for
// private channels) and the member_joined_channel bot event.

function verified(request, body) {
  const secret = process.env.SLACK_SIGNING_SECRET;
  const ts = request.headers.get("x-slack-request-timestamp");
  const sig = request.headers.get("x-slack-signature") || "";
  if (!secret || !ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = "v0=" + createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");
  return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

async function userChannels(user) {
  const ids = new Set();
  let cursor;
  do {
    const r = await slack("users.conversations", {
      user,
      types: "public_channel,private_channel",
      exclude_archived: "true",
      limit: "1000",
      ...(cursor ? { cursor } : {}),
    });
    if (!r.ok) throw new Error(`users.conversations: ${r.error}`);
    r.channels.forEach((c) => ids.add(c.id));
    cursor = r.response_metadata?.next_cursor;
  } while (cursor);
  return ids;
}

async function onJoin({ user, channel }) {
  const channels = taiyakiChannels();
  if (!channels.includes(channel)) return;

  const info = await slack("users.info", { user });
  const u = info.user;
  if (!u || u.is_bot || u.deleted || u.is_restricted || u.is_ultra_restricted) {
    console.log("Slack: join skipped, not a full member", user, info.error || "");
    return;
  }

  // the bot's memory wins; if it can't be read, fall back to the membership rule
  let remembered = null;
  try {
    remembered = await alreadySynced(user);
  } catch (err) {
    console.error("Slack:", err.message);
  }
  if (remembered) {
    console.log("Slack: join skipped, already synced", u.name);
    return;
  }

  const others = channels.filter((c) => c !== channel);
  const mine = await userChannels(user);
  if (others.some((c) => mine.has(c))) {
    // already around from before the bot kept track: just note them down
    if (remembered === false) await rememberSynced(user, u.name, "existing");
    console.log("Slack: join skipped, already in another Taiyaki channel", u.name);
    return;
  }

  // remember first, so the join events our own invites cause are ignored
  if (remembered === false) await rememberSynced(user, u.name, "join");
  const joined = await inviteToChannels(user, others);
  console.log("Slack: synced", u.name, `into ${joined}/${others.length} channels`);
}

export async function POST(request) {
  const body = await request.text();
  if (!verified(request, body)) {
    const ts = Number(request.headers.get("x-slack-request-timestamp"));
    console.warn("Slack: rejected unsigned request", {
      secretSet: Boolean(process.env.SLACK_SIGNING_SECRET),
      hasSignature: request.headers.has("x-slack-signature"),
      ageSeconds: ts ? Math.round(Date.now() / 1000 - ts) : null,
    });
    return new NextResponse("bad signature", { status: 401 });
  }

  const payload = JSON.parse(body);
  if (payload.type === "url_verification") return NextResponse.json({ challenge: payload.challenge });

  const event = payload.event;
  console.log("Slack: event", event?.type, event?.channel, event?.user, request.headers.get("x-slack-retry-num") ? "(retry)" : "");

  // Slack retries if we're slow; the first delivery already handled it
  if (request.headers.get("x-slack-retry-num")) return new NextResponse(null, { status: 200 });

  if (payload.type === "event_callback" && event?.type === "member_joined_channel") {
    // reply within Slack's 3s window, do the work afterwards
    after(() => onJoin(event).catch((err) => console.error("Slack: join handler error", err)));
  }
  return new NextResponse(null, { status: 200 });
}
