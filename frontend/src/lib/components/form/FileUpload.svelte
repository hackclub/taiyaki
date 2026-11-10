<script lang="ts">
	import { api } from '#lib/api/index.ts';

	interface Props {
		label?: string;
		mediaUrl?: string | null;
		mediaPreview?: string | null;
		onupload?: (url: string, preview: string) => void;
		onerror?: (msg: string) => void;
		hideHint?: boolean;
		// small preview beside the picker instead of a big one under it
		compact?: boolean;
	}

	let {
		label = 'Screenshot',
		mediaUrl = $bindable(null),
		mediaPreview = $bindable(null),
		onupload,
		onerror,
		hideHint = false,
		compact = false,
	}: Props = $props();

	let uploading = $state(false);
	let fileName = $state<string | null>(null);

	async function handleFileSelect(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		fileName = file.name;

		const preview = URL.createObjectURL(file);
		mediaPreview = preview;
		uploading = true;

		const formData = new FormData();
		formData.append('file', file);

		const { data } = await api.POST('/api/uploads', {
			body: formData as any,
			bodySerializer: (body: any) => body,
		});

		if (data) {
			const uploadData = data as unknown as { url: string };
			mediaUrl = uploadData.url;
			onupload?.(uploadData.url, preview);
		} else {
			mediaPreview = null;
			mediaUrl = null;
			input.value = '';
			fileName = null;
			onerror?.('Failed to upload file. Please try again.');
		}

		uploading = false;
	}
</script>

<div class="upload" class:compact>
	<!-- The browser's own file button can't be restyled (or lowercased), so the
	     real input is hidden and this label stands in for it. -->
	<label>
		{label}
		<span class="picker">
			<input type="file" accept="image/*" disabled={uploading} onchange={handleFileSelect} />
			<span class="tk-button tk-button--ghost choose" aria-hidden="true">
				{mediaUrl && !fileName ? 'replace' : 'choose file'}
			</span>
			<span class="name">{uploading ? 'uploading…' : (fileName ?? (mediaUrl ? 'current screenshot' : 'no file chosen'))}</span>
		</span>
	</label>
	<!-- right under the picker it reads as a note about it; under a big
	     preview it looked like a caption for the screenshot -->
	{#if !hideHint}
		<p class="tk-muted hint">If your project is difficult to experience, we recommend adding a video to your README.</p>
	{/if}
	{#if uploading && !compact}
		<p class="tk-muted">Uploading…</p>
	{/if}
	{#if mediaPreview}
		<img src={mediaPreview} alt="Upload preview" />
	{/if}
</div>

<style>
	.upload {
		margin: 4px 0 8px;
	}

	label {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.picker {
		position: relative;
		display: flex;
		align-items: center;
		gap: 14px;
		font-weight: 400;
		cursor: var(--cursor-hand);
	}

	/* invisible but still focusable and clickable through the label */
	.picker input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}

	.picker input:focus-visible + .choose {
		outline: 3px dashed var(--ink);
		outline-offset: 3px;
	}

	/* quieter than the form's main button: small, pale, no shadow (pale, not
	   white, so it still shows up on the white cards it sits in) */
	.choose {
		pointer-events: none;
		--box-fill: var(--sky-pale);
		--box-shadow: 0 0 0 transparent;
		margin: 0;
		padding: 6px 16px 3px;
		font-size: 18px;
	}

	.name {
		font-style: italic;
		color: var(--ink-soft);
	}

	.hint {
		margin: 8px 0 0;
		font-size: 17px;
		line-height: 1.35;
	}

	/* a small thumbnail first, then the label and picker beside it */
	.compact {
		display: flex;
		flex-direction: row-reverse;
		justify-content: flex-end;
		align-items: center;
		gap: 18px;
		margin: 2px 0 4px;
	}

	.compact label {
		min-width: 0;
		gap: 6px;
	}

	.compact img {
		flex: none;
		height: 84px;
		width: auto;
		max-width: 150px;
		object-fit: cover;
		margin: 0;
	}

	/* plain, no offset shadow: it's someone's screenshot, not one of our boxes */
	img {
		display: block;
		max-width: 100%;
		max-height: 220px;
		margin: 12px 0 8px;
	}
</style>
