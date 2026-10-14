// Shared Slack helpers for the RSVP route and the Slack events route.
// Needs SLACK_BOT_TOKEN and SLACK_CHANNEL_IDS (comma-separated), with the bot
// already in each channel.

export function taiyakiChannels() {
  return (process.env.SLACK_CHANNEL_IDS || "").split(",").map((c) => c.trim()).filter(Boolean);
}

export async function slack(method, params) {
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params),
  });
  return res.json();
}

// Invites a user to each channel; already being there counts as success.
// Returns how many channels they ended up in.
export async function inviteToChannels(user, channels) {
  let joined = 0;
  for (const channel of channels) {
    const r = await slack("conversations.invite", { channel, users: user });
    if (r.ok || r.error === "already_in_channel") joined++;
    else console.error("Slack: invite failed", channel, user, r.error);
  }
  return joined;
}
