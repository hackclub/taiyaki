<script lang="ts">
	import type { components } from '#lib/api/index.ts';
	import Markdown from '../announcements/Markdown.svelte';

	type Devlog = components['schemas']['DevlogResponse'];

	interface Props {
		/** Newest first, as the API returns them */
		devlogs: Devlog[];
		/** Owner view only: shows a delete button on each entry */
		ondelete?: (devlog: Devlog) => void;
		deletingId?: number | null;
	}

	let { devlogs, ondelete, deletingId = null }: Props = $props();

	// Hours logged between this devlog and the one before it (the next entry,
	// since the list is newest first). The oldest devlog counts from zero.
	function hoursSince(i: number): number | null {
		const current = devlogs[i].hackatimeHours;
		if (current == null) return null;
		const previous = devlogs[i + 1]?.hackatimeHours ?? 0;
		return Math.max(0, Math.round((current - previous) * 10) / 10);
	}

	function formatDate(iso: string) {
		return new Date(iso).toLocaleDateString('en-US', {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		});
	}
</script>

<ol class="timeline">
	{#each devlogs as devlog, i (devlog.devlogId)}
		{@const since = hoursSince(i)}
		<li>
			<p class="meta tk-row">
				<span class="tk-muted">{formatDate(devlog.createdAt)}</span>
				{#if since !== null && since > 0}
					<span class="tk-tag tk-tag--grass">+{since}h</span>
				{/if}
			</p>
			<div class="body">
				<Markdown source={devlog.content} />
			</div>
			{#if devlog.imageUrls.length > 0}
				<ul class="gallery" class:single={devlog.imageUrls.length === 1}>
					{#each devlog.imageUrls as url, n (n)}
						<li>
							<a href={url} target="_blank" rel="noopener noreferrer">
								<img src={url} alt="Screenshot {n + 1}" loading="lazy" />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			{#if devlog.videoUrl}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video src={devlog.videoUrl} controls playsinline preload="metadata"></video>
			{/if}
			{#if ondelete}
				<button
					type="button"
					class="tk-plain delete"
					onclick={() => ondelete(devlog)}
					disabled={deletingId === devlog.devlogId}
				>
					{deletingId === devlog.devlogId ? 'deleting…' : 'delete'}
				</button>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0 0 0 22px;
		border-left: 4px dashed var(--sky);
	}

	/* direct children only, so the screenshot grid's items don't get a dot */
	.timeline > li {
		position: relative;
		padding: 0 0 28px 8px;
	}

	.timeline > li:last-child {
		padding-bottom: 4px;
	}

	/* the dot on the timeline */
	.timeline > li::before {
		content: '';
		position: absolute;
		left: -35px;
		top: 6px;
		width: 22px;
		height: 22px;
		background: var(--sky-deep);
		box-shadow: -4px 3px 0 var(--sky-pale);
	}

	.meta {
		margin-bottom: 4px;
	}

	.body :global(p:last-child) {
		margin-bottom: 0;
	}

	.gallery {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 18px 14px;
		max-width: 640px;
		margin: 12px 0 0;
		padding: 0;
	}

	.gallery a {
		display: block;
		box-shadow: -10px 8px 0 var(--sky);
	}

	.gallery img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 10;
		object-fit: cover;
	}

	/* one screenshot keeps its own shape, like before */
	.gallery.single {
		display: block;
	}

	.gallery.single a {
		display: inline-block;
	}

	.gallery.single img {
		width: auto;
		max-width: 100%;
		max-height: 360px;
		aspect-ratio: auto;
	}

	video {
		display: block;
		max-width: min(100%, 640px);
		max-height: 360px;
		margin: 20px 0 0;
		background: #000;
		box-shadow: -10px 8px 0 var(--sky);
	}

	/* a plain underlined link in the dark body brown, so it reads clearly */
	.delete {
		margin-top: 14px;
		font-size: 18px;
		color: var(--ink);
	}
</style>
