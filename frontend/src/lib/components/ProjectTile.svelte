<script lang="ts">
	import type { components } from '#lib/api/index.ts';

	interface Props {
		project: components['schemas']['ProjectResponse'];
		/** Submission status label, when known */
		status?: string | null;
	}

	let { project, status }: Props = $props();

	const hours = $derived(project.nowHackatimeHours ?? 0);
	const approved = $derived(project.approvedHours ?? 0);
</script>

<a href="/app?window=project&project={project.projectId}" class="tk-tile">
	{#if project.screenshotUrl}
		<img src={project.screenshotUrl} alt="" class="tk-tile-cover" />
	{/if}
	<div class="tk-tile-body body">
		<h3>{project.projectTitle}</h3>
		{#if project.description}
			<p class="tk-muted">{project.description}</p>
		{/if}
		<p class="tk-row tags">
			{#if hours === 0}
				<span class="tk-tag tk-tag--warn">no Hackatime yet</span>
			{:else}
				<span class="tk-tag">{hours.toFixed(1)}h tracked</span>
			{/if}
			{#if approved > 0}
				<span class="tk-tag tk-tag--grass">{approved}h approved</span>
			{/if}
			{#if status}
				<span class="tk-tag">{status}</span>
			{/if}
		</p>
	</div>
</a>

<style>
	/* the body fills the tile so the tags can sit on its bottom edge */
	.body {
		flex: 1;
		display: flex;
		flex-direction: column;
	}

	.tags {
		margin-top: auto;
		margin-bottom: 0;
		padding-top: 12px;
		gap: 10px 14px;
	}
</style>
