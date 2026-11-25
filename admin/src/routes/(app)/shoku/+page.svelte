<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { api } from '#lib/api/index.ts';
	import { Button, Checkbox, Select, TextField } from '#lib/components/index.ts';
	import type { components } from '#lib/api/index.ts';
	import { mrkdwnToHtml, parseSlackMessageLink } from './mrkdwn.ts';

	type Channel = components['schemas']['ShokuChannelResponse'];
	type Sent = components['schemas']['ShokuMessageResponse'] & { where: string; text: string; at: Date };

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

	// the backend sends errors as { error: '...' }
	const errorText = (e: unknown) =>
		(e as { error?: string; message?: string })?.error ?? (e as { message?: string })?.message;

	onMount(async () => {
		const { data, error } = await api.GET('/api/admin/shoku/channels');
		if (error || !data) loadError = errorText(error) ?? "Couldn't load shoku!'s channels.";
		else channels = data;
		loading = false;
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
	const preview = $derived(mrkdwnToHtml(text));

	// Any edit after "Send" asks for a fresh confirmation.
	$effect(() => {
		void [text, target, broadcast, unfurl];
		confirming = false;
	});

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

				<label class="block space-y-1">
					<span class="text-sm font-medium text-ds-text">Message</span>
					<textarea rows="6" bind:value={text} maxlength="3000" placeholder="hi hi :D" class={inputClass}></textarea>
					<span class="block text-xs text-ds-text-secondary">
						Slack formatting: <code>*bold*</code>, <code>_italic_</code>, <code>~strike~</code>, <code>`code`</code>,
						<code>&lt;https://link|text&gt;</code>. Mention someone with <code>&lt;@U012ABC&gt;</code> (their Slack ID),
						or <code>&lt;!here&gt;</code>. Emoji work as <code>:blorb-hi:</code>.
					</span>
				</label>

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
						<span class="mr-auto text-sm text-ds-text">Post this as shoku! in {where}?</span>
						<Button variant="ghost" onclick={() => (confirming = false)} disabled={sending}>Cancel</Button>
						<Button variant="approve" onclick={send} disabled={!canSend}>{sending ? 'Sending…' : 'Yes, send it'}</Button>
					{:else}
						<Button variant="approve" onclick={() => ((confirming = true), (sendError = ''))} disabled={!canSend}>
							Send as shoku!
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
