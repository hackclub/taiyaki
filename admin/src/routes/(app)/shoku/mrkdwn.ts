/**
 * A rough preview of Slack mrkdwn as HTML: *bold*, _italic_, ~strike~,
 * `code`, ```blocks```, > quotes, <url|links>, <@U…> mentions and
 * <!here>-style broadcasts. Everything is escaped first, so it's safe for
 * {@html}. Slack's own rendering is the real thing; this is close enough to
 * catch mistakes before sending.
 */
export function mrkdwnToHtml(text: string, names: Map<string, string> = new Map()): string {
	const escape = (s: string) =>
		s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

	// Code blocks first, so nothing inside them is formatted.
	const blocks: string[] = [];
	let out = text.replace(/```([\s\S]*?)```/g, (_, code: string) => {
		blocks.push(`<pre class="mrkdwn-pre">${escape(code.replace(/^\n/, ''))}</pre>`);
		return `\u0000${blocks.length - 1}\u0000`;
	});
	const inline: string[] = [];
	out = out.replace(/`([^`\n]+)`/g, (_, code: string) => {
		inline.push(`<code class="mrkdwn-code">${escape(code)}</code>`);
		return `\u0001${inline.length - 1}\u0001`;
	});

	// Slack's angle-bracket tokens, before escaping eats the brackets.
	const tokens: string[] = [];
	out = out.replace(/<([^<>\n]+)>/g, (full, inner: string) => {
		let html: string;
		if (inner.startsWith('@')) {
			const id = inner.slice(1).split('|')[0];
			html = `<span class="mrkdwn-mention">@${escape(names.get(id) ?? id)}</span>`;
		} else if (inner.startsWith('#')) {
			const [id, label] = inner.slice(1).split('|');
			html = `<span class="mrkdwn-mention">#${escape(label ?? id)}</span>`;
		} else if (inner.startsWith('!')) {
			html = `<span class="mrkdwn-mention">@${escape(inner.slice(1).split('|')[0])}</span>`;
		} else if (/^(https?:|mailto:)/.test(inner)) {
			const [url, label] = inner.split('|');
			html = `<a class="mrkdwn-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${escape(label ?? url)}</a>`;
		} else {
			return full;
		}
		tokens.push(html);
		return `\u0002${tokens.length - 1}\u0002`;
	});

	out = escape(out)
		.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<strong>$2</strong>')
		.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, '$1<em>$2</em>')
		.replace(/(^|[\s(])~([^~\n]+)~(?=$|[\s).,!?:;])/g, '$1<s>$2</s>')
		.replace(/^&gt; ?(.*)$/gm, '<span class="mrkdwn-quote">$1</span>');

	return out
		.replace(/\u0002(\d+)\u0002/g, (_, i: string) => tokens[Number(i)])
		.replace(/\u0001(\d+)\u0001/g, (_, i: string) => inline[Number(i)])
		.replace(/\u0000(\d+)\u0000/g, (_, i: string) => blocks[Number(i)]);
}

/**
 * The channel and thread a Slack message link points at (same rules as the
 * backend's parseSlackMessageLink), or null if it isn't one.
 */
export function parseSlackMessageLink(url: string): { channel: string; threadTs: string } | null {
	let parsed: URL;
	try {
		parsed = new URL(url.trim());
	} catch {
		return null;
	}
	if (!/(^|\.)slack\.com$/.test(parsed.hostname)) return null;
	const match = parsed.pathname.match(/\/archives\/([CGD][A-Z0-9]+)\/p(\d{16})\/?$/);
	if (!match) return null;
	const threadTs = parsed.searchParams.get('thread_ts');
	if (threadTs && /^\d+\.\d+$/.test(threadTs)) return { channel: match[1], threadTs };
	return { channel: match[1], threadTs: `${match[2].slice(0, 10)}.${match[2].slice(10)}` };
}
