<script lang="ts">
	import { api, type components } from '#lib/api/index.ts';
	import { FileUpload } from '#lib/components/form/index.ts';

	type Devlog = components['schemas']['DevlogResponse'];

	interface Props {
		projectId: number;
		onposted: (devlog: Devlog) => void;
	}

	let { projectId, onposted }: Props = $props();

	const MAX = 2000;

	let content = $state('');
	let mediaUrl = $state<string | null>(null);
	let mediaPreview = $state<string | null>(null);
	let posting = $state(false);
	let error = $state<string | null>(null);
	// Bumped after each post so FileUpload remounts with an empty file input.
	let uploadKey = $state(0);

	async function post(e: SubmitEvent) {
		e.preventDefault();
		if (!content.trim()) {
			error = 'Write a little about what you worked on first.';
			return;
		}
		posting = true;
		error = null;

		const { data, response } = await api
			.POST('/api/projects/auth/{projectId}/devlogs', {
				params: { path: { projectId } },
				body: { content: content.trim(), mediaUrl: mediaUrl || undefined },
			})
			.catch(() => ({ data: undefined, response: undefined }));

		if (data) {
			onposted(data);
			content = '';
			mediaUrl = null;
			mediaPreview = null;
			uploadKey++;
		} else {
			let message = 'Something broke, try again?';
			try {
				const body = await response?.json();
				if (body?.message) message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
			} catch {}
			error = message;
		}
		posting = false;
	}
</script>

<form onsubmit={post} class="composer">
	<label for="devlog-content">What did you work on?</label>
	<textarea
		id="devlog-content"
		rows={4}
		maxlength={MAX}
		placeholder="accidentally pushed my api keys to prod!"
		bind:value={content}
	></textarea>
	<p class="tk-muted count">{content.length}/{MAX} · markdown works</p>

	<!-- the screenshot picker on the left, post on the right of the same row -->
	<div class="bottom-row">
		{#key uploadKey}
			<FileUpload label="Screenshot (optional)" hideHint bind:mediaUrl bind:mediaPreview onerror={(msg) => (error = msg)} />
		{/key}
		<button type="submit" class="tk-button--grass post" disabled={posting}>
			{posting ? 'posting…' : 'post devlog'}
		</button>
	</div>

	{#if error}
		<p role="alert">{error}</p>
	{/if}
</form>

<style>
	.composer {
		max-width: none;
		margin-bottom: 28px;
	}

	/* lines the box's left edge up with the heading and label above it */
	textarea {
		margin-left: 0;
	}

	.bottom-row {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
	}

	/* one box, no shadow copy behind it, lined up with the file picker's row */
	.post {
		--box-shadow: 0 0 0 transparent;
		/* plain white letters, no dark copy behind them */
		text-shadow: none;
		margin: 0 0 8px;
	}

	.count {
		margin: -8px 0 4px;
		font-size: 16px;
		text-align: right;
	}
</style>
