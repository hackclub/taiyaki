<script lang="ts">
	import { onDestroy } from 'svelte';
	import { api } from '#lib/api/index.ts';

	// Matches MAX_DEVLOG_IMAGES and MAX_VIDEO_BYTES in the backend.
	const MAX_IMAGES = 4;
	const MAX_VIDEO_MB = 50;
	const MAX_VIDEO_SECONDS = 60;
	const VIDEO_TYPES = 'video/mp4,video/webm,video/quicktime';

	interface Props {
		imageUrls?: string[];
		videoUrl?: string | null;
		/** True while any file is still going up, so the composer can hold the post */
		uploading?: boolean;
		onerror?: (msg: string) => void;
	}

	let {
		imageUrls = $bindable([]),
		videoUrl = $bindable(null),
		uploading = $bindable(false),
		onerror,
	}: Props = $props();

	// Local previews, so thumbnails show up before the CDN answers.
	type Item = { id: number; preview: string; url: string | null };
	let images = $state<Item[]>([]);
	let video = $state<Item | null>(null);
	let nextId = 0;
	let pending = 0;

	function track(delta: 1 | -1) {
		pending += delta;
		uploading = pending > 0;
	}

	function syncImages() {
		imageUrls = images.filter((i) => i.url).map((i) => i.url!);
	}

	async function upload(file: File, path: '/api/uploads' | '/api/uploads/video') {
		const formData = new FormData();
		formData.append('file', file);
		const { data, response } = await api
			.POST(path, { body: formData as any, bodySerializer: (body: any) => body })
			.catch(() => ({ data: undefined, response: undefined }));
		if (data) return (data as unknown as { url: string }).url;
		if (response?.status === 413) throw new Error('That file is too big.');
		let message = 'Upload failed, try again?';
		try {
			const body = await response?.json();
			if (typeof body?.message === 'string') message = body.message;
		} catch {}
		throw new Error(message);
	}

	async function addImages(e: Event) {
		const input = e.target as HTMLInputElement;
		const files = Array.from(input.files ?? []).filter((f) => f.type.startsWith('image/'));
		input.value = '';
		const room = MAX_IMAGES - images.length;
		if (files.length > room) onerror?.(`Only ${MAX_IMAGES} screenshots per devlog, kept the first ${room}.`);

		const added = files.slice(0, room).map((file) => {
			const item: Item = { id: nextId++, preview: URL.createObjectURL(file), url: null };
			return { file, item };
		});
		images = [...images, ...added.map((a) => a.item)];

		// One at a time: the upload route is rate limited.
		for (const { file, item } of added) {
			track(1);
			try {
				const url = await upload(file, '/api/uploads');
				const live = images.find((i) => i.id === item.id);
				if (live) live.url = url;
			} catch (err) {
				removeImage(item.id);
				onerror?.((err as Error).message);
			}
			track(-1);
			syncImages();
		}
	}

	function removeImage(id: number) {
		const item = images.find((i) => i.id === id);
		if (item) URL.revokeObjectURL(item.preview);
		images = images.filter((i) => i.id !== id);
		syncImages();
	}

	function clipLength(file: File): Promise<number> {
		return new Promise((resolve) => {
			const probe = document.createElement('video');
			probe.preload = 'metadata';
			probe.onloadedmetadata = () => {
				URL.revokeObjectURL(probe.src);
				resolve(probe.duration);
			};
			// The browser can't read it (e.g. an odd codec); let the server decide.
			probe.onerror = () => {
				URL.revokeObjectURL(probe.src);
				resolve(0);
			};
			probe.src = URL.createObjectURL(file);
		});
	}

	async function addVideo(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;

		if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
			onerror?.(`Clips can be up to ${MAX_VIDEO_MB} MB.`);
			return;
		}
		if ((await clipLength(file)) > MAX_VIDEO_SECONDS + 0.5) {
			onerror?.(`Keep clips under ${MAX_VIDEO_SECONDS} seconds.`);
			return;
		}

		const item: Item = { id: nextId++, preview: URL.createObjectURL(file), url: null };
		video = item;
		track(1);
		try {
			const url = await upload(file, '/api/uploads/video');
			if (video?.id === item.id) {
				video.url = url;
				videoUrl = url;
			}
		} catch (err) {
			if (video?.id === item.id) removeVideo();
			onerror?.((err as Error).message);
		}
		track(-1);
	}

	function removeVideo() {
		if (video) URL.revokeObjectURL(video.preview);
		video = null;
		videoUrl = null;
	}

	onDestroy(() => {
		for (const i of images) URL.revokeObjectURL(i.preview);
		if (video) URL.revokeObjectURL(video.preview);
	});
</script>

<div class="media">
	<p class="label">Screenshots or a clip (at least one)</p>
	<div class="pickers">
		<!-- The browser's own file button can't be restyled, so the real input is
		     hidden inside a label that looks like a button (same as FileUpload). -->
		<label class="picker" class:off={images.length >= MAX_IMAGES}>
			<input type="file" accept="image/*" multiple disabled={images.length >= MAX_IMAGES} onchange={addImages} />
			<span class="tk-button tk-button--ghost choose" aria-hidden="true">add screenshots</span>
			<span class="sr-only">Add screenshots</span>
		</label>
		<label class="picker" class:off={video !== null}>
			<input type="file" accept={VIDEO_TYPES} disabled={video !== null} onchange={addVideo} />
			<span class="tk-button tk-button--ghost choose" aria-hidden="true">add a clip</span>
			<span class="sr-only">Add a clip</span>
		</label>
	</div>
	<p class="tk-muted hint">
		up to {MAX_IMAGES} screenshots + one clip (mp4/webm/mov, {MAX_VIDEO_SECONDS}s, {MAX_VIDEO_MB} MB)
	</p>

	{#if images.length || video}
		<ul class="thumbs">
			{#each images as image (image.id)}
				<li class:loading={!image.url}>
					<img src={image.preview} alt="Screenshot preview" />
					<button type="button" class="tk-plain remove" aria-label="Remove screenshot" onclick={() => removeImage(image.id)}
						>×</button
					>
				</li>
			{/each}
			{#if video}
				<li class="clip" class:loading={!video.url}>
					<video src={video.preview} muted playsinline preload="metadata"></video>
					<span class="tk-tag badge">clip</span>
					<button type="button" class="tk-plain remove" aria-label="Remove clip" onclick={removeVideo}>×</button>
				</li>
			{/if}
		</ul>
		{#if uploading}
			<p class="tk-muted">uploading…</p>
		{/if}
	{/if}
</div>

<style>
	.media {
		margin: 4px 0 8px;
	}

	.label {
		margin: 0 0 8px;
		font-weight: 700;
	}

	.pickers {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}

	.picker {
		position: relative;
		cursor: var(--cursor-hand);
	}

	.picker.off {
		cursor: default;
		opacity: 0.55;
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

	.choose {
		pointer-events: none;
		--box-fill: var(--sky-pale);
		--box-shadow: 0 0 0 transparent;
		margin: 0;
		padding: 6px 16px 3px;
		font-size: 18px;
	}

	.hint {
		margin: 6px 0 0;
		font-size: 16px;
	}

	.thumbs {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin: 14px 0 0;
		padding: 0;
	}

	.thumbs li {
		position: relative;
		width: 120px;
		height: 90px;
	}

	.thumbs img,
	.thumbs video {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.loading img,
	.loading video {
		opacity: 0.45;
	}

	.badge {
		position: absolute;
		left: 6px;
		bottom: 6px;
		font-size: 14px;
	}

	/* .thumbs in front so it beats the theme's .tk .tk-plain reset */
	/* sits inside the thumbnail's top-right corner, not on its edge */
	.thumbs .remove {
		position: absolute;
		top: 4px;
		right: 4px;
		width: 18px;
		height: 18px;
		line-height: 17px;
		text-align: center;
		text-decoration: none;
		font-size: 15px;
		background: rgb(255 255 255 / 0.9);
		color: var(--ink);
	}

	/* only on hover (or keyboard focus); touch screens can't hover, so they
	   keep it showing */
	@media (hover: hover) {
		.thumbs .remove {
			opacity: 0;
			transition: opacity 0.12s;
		}

		.thumbs li:hover .remove,
		.thumbs li:focus-within .remove {
			opacity: 1;
		}
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
