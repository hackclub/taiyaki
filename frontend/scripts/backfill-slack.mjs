// One-time catch-up for the Taiyaki channels: anyone already in one of them
// (from before the Slack events endpoint was live) gets added to the ones
// they're missing, and recorded in Slack Members so the bot leaves them alone
// afterwards. People already in Slack Members are skipped, so anyone the bot
// synced who then left a channel isn't pushed back in.
// Dry run by default; pass --apply to actually invite and record.
// Usage (from frontend/): node --env-file=.env scripts/backfill-slack.mjs [--apply]
// Needs SLACK_BOT_TOKEN, SLACK_CHANNEL_IDS, AIRTABLE_TOKEN, AIRTABLE_BASE_ID
// (and SLACK_MEMBERS_TABLE if it isn't "Slack Members").

const APPLY = process.argv.includes("--apply");
const { SLACK_BOT_TOKEN, SLACK_CHANNEL_IDS, AIRTABLE_TOKEN, AIRTABLE_BASE_ID, SLACK_MEMBERS_TABLE = "Slack Members" } =
  process.env;
const channels = (SLACK_CHANNEL_IDS || "").split(",").map((c) => c.trim()).filter(Boolean);
if (!SLACK_BOT_TOKEN || !channels.length || !AIRTABLE_TOKEN || !AIRTABLE_BASE_ID) {
  console.error("missing SLACK_BOT_TOKEN / SLACK_CHANNEL_IDS / AIRTABLE_TOKEN / AIRTABLE_BASE_ID");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// waits out rate limits instead of failing
async function slack(method, params) {
  for (;;) {
    const res = await fetch(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${SLACK_BOT_TOKEN}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    });
    if (res.status === 429) {
      await sleep((Number(res.headers.get("retry-after")) || 5) * 1000);
      continue;
    }
    return res.json();
  }
}

const membersUrl = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(SLACK_MEMBERS_TABLE)}`;
async function airtable(url, init = {}) {
  for (;;) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}`, "Content-Type": "application/json", ...init.headers },
    });
    if (res.status === 429) {
      await sleep(30_000);
      continue;
    }
    if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
    return res.json();
  }
}

async function channelMembers(channel) {
  const ids = new Set();
  let cursor;
  do {
    const r = await slack("conversations.members", { channel, limit: "1000", ...(cursor ? { cursor } : {}) });
    if (!r.ok) throw new Error(`conversations.members ${channel}: ${r.error}`);
    r.members.forEach((m) => ids.add(m));
    cursor = r.response_metadata?.next_cursor;
  } while (cursor);
  return ids;
}

async function rememberedIds() {
  const ids = new Set();
  let offset;
  do {
    const q = new URLSearchParams([["pageSize", "100"], ["fields[]", "Slack ID"], ...(offset ? [["offset", offset]] : [])]);
    const r = await airtable(`${membersUrl}?${q}`);
    r.records.forEach((rec) => rec.fields["Slack ID"] && ids.add(rec.fields["Slack ID"]));
    offset = r.offset;
  } while (offset);
  return ids;
}

// --- who's where ---
const members = {};
const names = {};
for (const channel of channels) {
  const info = await slack("conversations.info", { channel });
  names[channel] = info.ok ? `#${info.channel.name}` : channel;
  members[channel] = await channelMembers(channel);
  console.log(`${names[channel]}: ${members[channel].size} members`);
}

const remembered = await rememberedIds(); // throws if the table doesn't exist yet
console.log(`Slack Members: ${remembered.size} already recorded`);

const everyone = new Set(channels.flatMap((c) => [...members[c]]));
const todo = []; // { id, name, missing: [channel] }
let skippedRemembered = 0, skippedNotPerson = 0;
for (const id of everyone) {
  if (remembered.has(id)) {
    skippedRemembered++;
    continue;
  }
  const u = (await slack("users.info", { user: id })).user;
  if (!u || u.is_bot || u.id === "USLACKBOT" || u.deleted || u.is_restricted || u.is_ultra_restricted) {
    skippedNotPerson++;
    continue;
  }
  todo.push({ id, name: u.name, missing: channels.filter((c) => !members[c].has(id)) });
}

console.log(`\n${everyone.size} people across the channels`);
console.log(`skipped: ${skippedRemembered} already in Slack Members, ${skippedNotPerson} bots/guests/deactivated`);
console.log(`to record: ${todo.length}, of whom ${todo.filter((t) => t.missing.length).length} are missing a channel`);
for (const c of channels) console.log(`  ${names[c]}: would add ${todo.filter((t) => t.missing.includes(c)).length}`);

if (!APPLY) {
  console.log("\ndry run, nothing changed. Re-run with --apply to invite and record.");
  process.exit(0);
}

// --- record first, so the join events our invites cause are ignored by the bot ---
for (let i = 0; i < todo.length; i += 10) {
  const batch = todo.slice(i, i + 10);
  await airtable(membersUrl, {
    method: "POST",
    body: JSON.stringify({
      records: batch.map((t) => ({
        fields: { "Slack ID": t.id, Name: t.name, Via: "backfill", "Added At": new Date().toISOString() },
      })),
      typecast: true,
    }),
  });
  await sleep(250); // Airtable allows 5 requests/second
}
console.log(`\nrecorded ${todo.length} in Slack Members`);

// --- invite, one call per channel per 1000 people ---
for (const channel of channels) {
  const ids = todo.filter((t) => t.missing.includes(channel)).map((t) => t.id);
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    const r = await slack("conversations.invite", { channel, users: chunk.join(","), force: "true" });
    // with force, ok can be true while some people still failed; those are in r.errors
    const failed = (r.errors || []).filter((e) => e.error !== "already_in_channel");
    if (r.ok) console.log(`${names[channel]}: invited ${chunk.length - failed.length}`);
    else console.error(`${names[channel]}: invite failed: ${r.error}`);
    for (const e of failed) console.error(`  ${e.user}: ${e.error}`);
  }
}
