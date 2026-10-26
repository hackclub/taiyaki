<script lang="ts">
	import { api } from '$lib/api';

	interface Props {
		label?: string;
		mediaUrl?: string | null;
		mediaPreview?: string | null;
		onupload?: (url: string, preview: string) => void;
		onerror?: (msg: string) => void;
		hideHint?: boolean;
	}

	let {
		label = 'Screenshot',
		mediaUrl = $bindable(null),
		mediaPreview = $bindable(null),
		onupload,
		onerror,
		hideHint = false,
	}: Props = $props();

	let uploading = $state(false);

	async function handleFileSelect(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;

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
			onerror?.('Failed to upload file. Please try again.');
		}

		uploading = false;
	}
</script>

<div>
	<label>
		{label}
		<input type="file" accept="image/*" disabled={uploading} onchange={handleFileSelect} />
	</label>
	{#if uploading}
		<p>Uploading…</p>
	{/if}
	{#if mediaPreview}
		<img src={mediaPreview} alt="Upload preview" />
	{/if}
	{#if !hideHint}
		<p>If your project is difficult to experience, we recommend adding a video to your README.</p>
	{/if}
</div>
