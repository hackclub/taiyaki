// Turns a Google Slides or Figma link into the URL of its embed player, or
// null for anything else. Guides use it to show a link that sits on its own
// line as the slides or design itself (see embedLinks below).
//
// The embed URL is rebuilt from the parts of the link we recognise, never
// passed through, so only these two hosts can ever end up in an iframe.
// Copy of frontend/src/lib/embeds.ts for the guide editor's preview; keep the two in sync.

export type Embed = { src: string; kind: 'slides' | 'figma'; title: string };

const SLIDES_ID = /^[A-Za-z0-9_-]+$/;
const FIGMA_TYPES = new Set(['file', 'design', 'proto', 'board', 'slides', 'deck']);

export function embedFor(href: string): Embed | null {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;

	if (url.hostname === 'docs.google.com') {
		// /presentation/d/<id>/edit… (shared) or /presentation/d/e/<id>/pub… (published to the web)
		const parts = url.pathname.split('/').filter(Boolean);
		if (parts[0] !== 'presentation' || parts[1] !== 'd') return null;
		const published = parts[2] === 'e';
		const id = published ? parts[3] : parts[2];
		if (!id || !SLIDES_ID.test(id)) return null;
		const path = published ? `d/e/${id}` : `d/${id}`;
		return {
			src: `https://docs.google.com/presentation/${path}/embed?start=false&loop=false&delayms=3000`,
			kind: 'slides',
			title: 'Google Slides',
		};
	}

	if (url.hostname === 'www.figma.com' || url.hostname === 'figma.com') {
		// /<type>/<key>/<name>?node-id=… (the name is only a label, so it's dropped)
		const [type, key] = url.pathname.split('/').filter(Boolean);
		if (!FIGMA_TYPES.has(type) || !key || !SLIDES_ID.test(key)) return null;
		// older links say /file/; the embed player calls those /design/
		const embed = new URL(`https://embed.figma.com/${type === 'file' ? 'design' : type}/${key}`);
		const node = url.searchParams.get('node-id');
		if (node) embed.searchParams.set('node-id', node);
		embed.searchParams.set('embed-host', 'taiyaki');
		return { src: embed.href, kind: 'figma', title: 'Figma' };
	}

	return null;
}

// Swaps every paragraph that is nothing but one Slides or Figma link for its
// embed. Runs on HTML that DOMPurify has already sanitized; the iframes are
// built here, after it, so sanitizing never has to allow iframes at all.
export function embedLinks(html: string): string {
	const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
	for (const p of doc.querySelectorAll('p')) {
		const link = p.querySelector(':scope > a:only-child');
		if (!link || p.textContent?.trim() !== link.textContent?.trim()) continue;
		const embed = embedFor(link.getAttribute('href') ?? '');
		if (!embed) continue;

		const box = doc.createElement('div');
		box.className = `embed embed-${embed.kind}`;
		const frame = doc.createElement('iframe');
		frame.src = embed.src;
		frame.title = embed.title;
		frame.loading = 'lazy';
		frame.allowFullscreen = true;
		frame.referrerPolicy = 'strict-origin-when-cross-origin';
		// the original link stays under it, for opening it full size
		const open = doc.createElement('a');
		open.href = link.getAttribute('href')!;
		open.target = '_blank';
		open.rel = 'noopener noreferrer';
		open.className = 'embed-open';
		open.textContent = `open in ${embed.title}`;
		box.append(frame, open);
		p.replaceWith(box);
	}
	return doc.body.innerHTML;
}
