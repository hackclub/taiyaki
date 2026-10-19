// Shared Slack helpers for the RSVP route and the Slack events route.
// Needs SLACK_BOT_TOKEN and SLACK_CHANNEL_IDS (comma-separated), with the bot
// already in each channel.
import { env } from '$env/dynamic/private';

export function taiyakiChannels() {
	return (env.SLACK_CHANNEL_IDS || '')
		.split(',')
		.map((c) => c.trim())
		.filter(Boolean);
}

export async function slack(method: string, params: Record<string, string>) {
	const res = await fetch(`https://slack.com/api/${method}`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${env.SLACK_BOT_TOKEN}`,
			'Content-Type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams(params)
	});
	return res.json();
}

// Memory of everyone the bot has ever synced into the channels, kept in an
// Airtable table (SLACK_MEMBERS_TABLE, default "Slack Members") whose primary
// field is "Slack ID". Once someone is in it they're never auto-added again,
// so leaving a channel sticks.
function membersTableUrl() {
	const table = env.SLACK_MEMBERS_TABLE || 'Slack Members';
	return `https://api.airtable.com/v0/${env.AIRTABLE_BASE_ID}/${encodeURIComponent(table)}`;
}

const airtableAuth = () => ({ Authorization: `Bearer ${env.AIRTABLE_TOKEN}` });

// true / false, or throws if the table can't be read (e.g. not created yet)
export async function alreadySynced(user: string) {
	const formula = encodeURIComponent(`{Slack ID}='${user.replace(/[^A-Z0-9]/gi, '')}'`);
	const res = await fetch(`${membersTableUrl()}?maxRecords=1&filterByFormula=${formula}`, { headers: airtableAuth() });
	if (!res.ok) throw new Error(`Slack Members lookup: ${res.status} ${await res.text()}`);
	return (await res.json()).records.length > 0;
}

export async function rememberSynced(user: string, name: string, via: string) {
	const res = await fetch(membersTableUrl(), {
		method: 'POST',
		headers: { ...airtableAuth(), 'Content-Type': 'application/json' },
		body: JSON.stringify({
			records: [{ fields: { 'Slack ID': user, Name: name || '', Via: via, 'Added At': new Date().toISOString() } }],
			typecast: true
		})
	});
	if (!res.ok) console.error("Slack: couldn't remember", user, res.status, await res.text());
}

// Invites a user to each channel; already being there counts as success.
// Returns how many channels they ended up in.
export async function inviteToChannels(user: string, channels: string[]) {
	let joined = 0;
	for (const channel of channels) {
		const r = await slack('conversations.invite', { channel, users: user });
		if (r.ok || r.error === 'already_in_channel') joined++;
		else console.error('Slack: invite failed', channel, user, r.error);
	}
	return joined;
}
