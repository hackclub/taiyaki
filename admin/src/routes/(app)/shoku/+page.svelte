<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { asset } from '$app/paths';
	import { api } from '#lib/api/index.ts';
	import { Button, Checkbox, Select, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { mrkdwnToHtml, parseSlackMessageLink } from './mrkdwn.ts';
	import GiveFish from './GiveFish.svelte';

	type Channel = components['schemas']['ShokuChannelResponse'];
	type Sent = components['schemas']['ShokuMessageResponse'] & { where: string; text: string; at: Date };
	type Person = components['schemas']['ShokuPersonResponse'];
	type MentionOption = { key: string; label: string; detail: string; insert: string };

	const CHANNEL_KEY = 'shoku:channel';
	const BROADCASTS = [
		{ word: 'here', detail: 'Everyone active in the channel' },
		{ word: 'channel', detail: 'Everyone in the channel' },
		{ word: 'everyone', detail: 'Everyone in the workspace (#general only)' },
	];

	let channels = $state<Channel[]>([]);
	let loading = $state(true);
	let loadError = $state('');

	let channel = $state('');
	let threadUrl = $state('');
	let text = $state('');
	let broadcast = $state(false);
	let unfurl = $state(false);

	let confirming = $state(false);
	let sending = $state(false);
	let sendError = $state('');
	let sent = $state<Sent[]>([]);

	let box = $state<HTMLTextAreaElement>();
	// The "@word" being typed at the caret, if any.
	let mention = $state<{ start: number; end: number; query: string } | null>(null);
	let people = $state<Person[]>([]);
	let active = $state(0);
	// Slack ID → name for people picked from the list, so the preview shows names.
	let names = $state<Record<string, string>>({});
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	let searchSeq = 0;

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) =>
		(e as { error?: string; message?: string })?.error ?? (e as { message?: string })?.message;

	onMount(async () => {
		const { data, error } = await api.GET('/api/admin/shoku/channels');
		if (error || !data) loadError = errorText(error) ?? "Couldn't load shoku!'s channels.";
		else channels = data;
		// Last channel used here, else the Taiyaki channel.
		let saved = '';
		try {
			saved = localStorage.getItem(CHANNEL_KEY) ?? '';
		} catch {}
		channel = (channels.find((c) => c.id === saved) ?? channels.find((c) => c.isDefault))?.id ?? '';
		loading = false;
	});

	$effect(() => {
		if (!channel) return;
		try {
			localStorage.setItem(CHANNEL_KEY, channel);
		} catch {}
	});

	const thread = $derived(threadUrl.trim() ? parseSlackMessageLink(threadUrl) : null);
	const threadInvalid = $derived(!!threadUrl.trim() && !thread);
	const target = $derived(thread?.channel ?? channel);
	const channelName = (id: string) => {
		const c = channels.find((x) => x.id === id);
		return c ? `#${c.name}` : id;
	};
	const where = $derived(target ? (thread ? `a thread in ${channelName(target)}` : channelName(target)) : '');
	const threadChannelUnknown = $derived(!!thread && !channels.some((c) => c.id === thread.channel));
	const canSend = $derived(!!text.trim() && !!target && !threadInvalid && !sending);
	const preview = $derived(mrkdwnToHtml(text, new Map(Object.entries(names))));
	// @here / @channel / @everyone ping a lot of people, so those ask twice.
	const pingsEveryone = $derived(/<!(here|channel|everyone)[|>]/.test(text));

	const options = $derived.by<MentionOption[]>(() => {
		if (!mention) return [];
		const q = mention.query.toLowerCase();
		const found = people.map((p) => ({
			key: p.slackUserId,
			label: p.name,
			detail: p.slackUsername ? `@${p.slackUsername}` : p.slackUserId,
			insert: `<@${p.slackUserId}>`,
		}));
		const special = BROADCASTS.filter((b) => b.word.startsWith(q)).map((b) => ({
			key: b.word,
			label: `@${b.word}`,
			detail: b.detail,
			insert: `<!${b.word}>`,
		}));
		return [...found, ...special];
	});

	// Any edit after "Send" asks for a fresh confirmation.
	$effect(() => {
		void [text, target, broadcast, unfurl];
		confirming = false;
	});

	function findMention() {
		if (!box) return;
		const caret = box.selectionStart;
		if (caret !== box.selectionEnd) return closeMention();
		const m = text.slice(0, caret).match(/(?:^|\s)@([\w.-]{0,30})$/);
		if (!m) return closeMention();
		mention = { start: caret - m[1].length - 1, end: caret, query: m[1] };
		active = 0;
		searchPeople(m[1]);
	}

	function closeMention() {
		mention = null;
		people = [];
		clearTimeout(searchTimer);
	}

	function searchPeople(q: string) {
		clearTimeout(searchTimer);
		if (!q) {
			people = [];
			return;
		}
		const seq = ++searchSeq;
		searchTimer = setTimeout(async () => {
			const { data } = await api.GET('/api/admin/shoku/people', { params: { query: { q } } });
			// Only the newest search counts; older answers can land late.
			if (seq === searchSeq && mention) people = data ?? [];
		}, 150);
	}

	async function pick(option: MentionOption) {
		if (!mention || !box) return;
		const { start, end } = mention;
		if (option.insert.startsWith('<@')) names[option.key] = option.label;
		const after = text.slice(end);
		const insert = option.insert + (after.startsWith(' ') ? '' : ' ');
		text = text.slice(0, start) + insert + after;
		closeMention();
		await tick();
		box.focus();
		box.setSelectionRange(start + insert.length, start + insert.length);
	}

	function onKeydown(e: KeyboardEvent) {
		if (mention && options.length) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				active = (active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
				return;
			}
			if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
				e.preventDefault();
				pick(options[active]);
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				closeMention();
				return;
			}
		}
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			trySend();
		}
	}

	function trySend() {
		if (!canSend) return;
		sendError = '';
		if (pingsEveryone && !confirming) confirming = true;
		else send();
	}

	async function send() {
		sending = true;
		sendError = '';
		const { data, error } = await api.POST('/api/admin/shoku/messages', {
			body: {
				text,
				...(thread ? { threadUrl: threadUrl.trim(), broadcast } : { channel }),
				unfurl,
			},
		});
		sending = false;
		confirming = false;
		if (error || !data) {
			sendError = errorText(error) ?? "Couldn't send it.";
			return;
		}
		sent.unshift({ ...data, where, text, at: new Date() });
		text = '';
		box?.focus();
	}

	const inputClass =
		'w-full rounded-lg border border-ds-border bg-ds-surface px-3 py-2 text-sm text-ds-text placeholder:text-ds-text-placeholder focus:border-ds-text-secondary focus:outline-none';
</script>

<div class="p-6">
	<div class="mx-auto max-w-3xl space-y-5">
		<div>
			<h1 class="text-2xl font-semibold text-ds-text">Post as shoku!</h1>
			<p class="mt-1 text-sm text-ds-text-secondary">
				Sends a Slack message from shoku! in a channel it's in, or as a reply in a thread. Everyone sees it as
				shoku!'s, and the backend logs which admin sent it.
			</p>
		</div>

		{#if loading}
			<p class="text-sm text-ds-text-secondary">Loading...</p>
		{:else}
			{#if loadError}
				<p class="text-sm text-ds-red">{loadError}</p>
			{/if}

			<section class="space-y-4 rounded-lg border border-ds-border bg-ds-surface p-4">
				<div class="grid gap-4 sm:grid-cols-2">
					<label class="block space-y-1">
						<span class="text-sm font-medium text-ds-text">Channel</span>
						<Select bind:value={channel} disabled={!!thread} class="w-full">
							<option value="">Pick a channel…</option>
							{#each channels as c (c.id)}
								<option value={c.id}>{c.isPrivate ? '🔒 ' : '#'}{c.name}</option>
							{/each}
						</Select>
						<span class="block text-xs text-ds-text-secondary">
							{#if thread}
								Set by the thread link.
							{:else}
								Only channels shoku! is in. Add it to another with <code>/invite @shoku!</code>.
							{/if}
						</span>
					</label>

					<label class="block space-y-1">
						<span class="text-sm font-medium text-ds-text">Reply in a thread <span class="font-normal text-ds-text-secondary">(optional)</span></span>
						<TextField bind:value={threadUrl} placeholder="https://hackclub.slack.com/archives/…" />
						<span class="block text-xs {threadInvalid ? 'text-ds-red' : 'text-ds-text-secondary'}">
							{#if threadInvalid}
								That isn't a Slack message link. Use Copy link on the message.
							{:else if thread}
								Replying in {channelName(thread.channel)}.
								{#if threadChannelUnknown}<span class="text-ds-red">shoku! may not be in that channel.</span>{/if}
							{:else}
								Paste a message's link (Copy link) to reply under it.
							{/if}
						</span>
					</label>
				</div>

				<div class="space-y-1">
					<label for="shoku-message" class="text-sm font-medium text-ds-text">Message</label>
					<div class="relative">
						<textarea
							id="shoku-message"
							rows="6"
							bind:this={box}
							bind:value={text}
							oninput={findMention}
							onclick={findMention}
							onkeydown={onKeydown}
							onblur={() => setTimeout(closeMention, 150)}
							maxlength="3000"
							placeholder="hi hi :D"
							role="combobox"
							aria-expanded={!!mention && options.length > 0}
							aria-controls="shoku-mentions"
							aria-autocomplete="list"
							class={inputClass}
						></textarea>
						{#if mention && options.length}
							<ul
								id="shoku-mentions"
								role="listbox"
								class="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-auto rounded-lg border border-ds-border bg-ds-surface py-1 shadow-lg"
							>
								{#each options as o, i (o.key)}
									<li role="option" aria-selected={i === active}>
										<button
											type="button"
											class="flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm {i === active
												? 'bg-ds-bg'
												: ''}"
											onmousedown={(e) => (e.preventDefault(), pick(o))}
											onmouseenter={() => (active = i)}
										>
											<span class="font-medium text-ds-text">{o.label}</span>
											<span class="truncate text-xs text-ds-text-secondary">{o.detail}</span>
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					</div>
					<span class="block text-xs text-ds-text-secondary">
						Type <code>@</code> and a name to mention someone (people who've signed in to Taiyaki), or
						<code>@here</code>. Slack formatting: <code>*bold*</code>, <code>_italic_</code>, <code>~strike~</code>,
						<code>`code`</code>, <code>&lt;https://link|text&gt;</code>. Emoji work as <code>:blorb-hi:</code>.
					</span>
				</div>

				<div class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ds-text-secondary">
					{#if thread}
						<label class="flex items-center gap-2"><Checkbox bind:checked={broadcast} /> Also send to the channel</label>
					{/if}
					<label class="flex items-center gap-2"><Checkbox bind:checked={unfurl} /> Show link previews</label>
				</div>

				{#if text.trim()}
					<div class="space-y-1">
						<span class="text-sm font-medium text-ds-text">Preview</span>
						<div class="flex gap-3 rounded-lg border border-ds-border bg-ds-bg p-3">
							<img src={asset('logos/taiyaki.png')} alt="" class="size-9 shrink-0 rounded-md" />
							<div class="min-w-0">
								<div class="flex items-center gap-1.5 text-sm">
									<span class="font-bold text-ds-text">shoku!</span>
									<span class="rounded bg-ds-border px-1 text-[10px] font-semibold text-ds-text-secondary">APP</span>
								</div>
								<div class="mrkdwn text-sm whitespace-pre-wrap break-words text-ds-text">{@html preview}</div>
							</div>
						</div>
						<p class="text-xs text-ds-text-secondary">Close to what Slack shows; emoji and mentions appear as text here.</p>
					</div>
				{/if}

				<div class="flex flex-wrap items-center justify-end gap-2">
					{#if sendError}<span class="mr-auto text-sm text-ds-red">{sendError}</span>{/if}
					{#if confirming}
						<span class="mr-auto text-sm text-ds-text">This pings everyone in {where}. Send it anyway?</span>
						<Button variant="ghost" onclick={() => (confirming = false)} disabled={sending}>Cancel</Button>
						<Button variant="approve" onclick={send} disabled={!canSend}>{sending ? 'Sending…' : 'Yes, send it'}</Button>
					{:else}
						<span class="text-xs text-ds-text-secondary">Ctrl/⌘ + Enter</span>
						<Button variant="approve" onclick={trySend} disabled={!canSend}>
							{sending ? 'Sending…' : where ? `Send to ${where}` : 'Send as shoku!'}
						</Button>
					{/if}
				</div>
			</section>

			{#if sent.length}
				<section class="space-y-2">
					<h2 class="text-base font-semibold text-ds-text">Sent just now</h2>
					<ul class="space-y-2">
						{#each sent as s (s.ts)}
							<li class="rounded-lg border border-ds-border bg-ds-surface px-4 py-3 text-sm">
								<div class="flex flex-wrap items-center justify-between gap-2 text-xs text-ds-text-secondary">
									<span>In {s.where} at {s.at.toLocaleTimeString(undefined, { timeStyle: 'short' })}</span>
									{#if s.permalink}
										<a class="underline" href={s.permalink} target="_blank" rel="noopener noreferrer">Open in Slack</a>
									{/if}
								</div>
								<p class="mt-1 line-clamp-3 whitespace-pre-wrap text-ds-text">{s.text}</p>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<GiveFish />
		{/if}
	</div>
</div>

<style>
	.mrkdwn :global(.mrkdwn-code) {
		border-radius: 4px;
		border: 1px solid var(--color-ds-border);
		padding: 0 3px;
		font-family: ui-monospace, monospace;
		font-size: 0.85em;
		color: var(--color-ds-red);
	}
	.mrkdwn :global(.mrkdwn-pre) {
		margin: 4px 0;
		border-radius: 4px;
		border: 1px solid var(--color-ds-border);
		padding: 6px 8px;
		font-family: ui-monospace, monospace;
		font-size: 0.85em;
		white-space: pre-wrap;
	}
	.mrkdwn :global(.mrkdwn-mention) {
		border-radius: 3px;
		background: rgba(29, 155, 209, 0.15);
		padding: 0 2px;
		color: #1d9bd1;
	}
	.mrkdwn :global(.mrkdwn-link) {
		color: #1d9bd1;
		text-decoration: underline;
	}
	.mrkdwn :global(.mrkdwn-quote) {
		display: inline-block;
		border-left: 4px solid var(--color-ds-border);
		padding-left: 8px;
	}
</style>
