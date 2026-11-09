<script lang="ts">
	import type { components } from '#lib/api/index.ts';
	import { SHIPPING_ENABLED } from '#lib/shipping.ts';

	interface Props {
		project: components['schemas']['ProjectResponse'];
		/** Submission status label, when known */
		status?: string | null;
	}

	let { project, status }: Props = $props();

	const hours = $derived(project.nowHackatimeHours ?? 0);
	const approved = $derived(project.approvedHours ?? 0);

	// Same first-ship rule as the project window and the backend's
	// `createSubmission`: 3 tracked hours, hardware exempt. Re-shipping an
	// approved project needs hours past its last approval, which only the
	// project window knows, so approved projects re-ship from there.
	const isHardware = $derived(project.projectType === 'hardware');
	const hasEnoughHours = $derived(isHardware || hours >= 3);
	const shippable = $derived(
		status != null && (status === 'unsubmitted' || status === 'rejected') && !project.permReject,
	);
</script>

<div class="tk-tile tile">
	<a href="/app?window=project&project={project.projectId}" class="main">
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

	{#if shippable}
		<div class="ship">
			{#if hasEnoughHours && SHIPPING_ENABLED}
				<a
					href="/app?window=ship&project={project.projectId}&step=presubmit"
					class="tk-button tk-button--grass ship-button"
				>
					{status === 'rejected' ? 're-ship it!' : 'ship it!'}
				</a>
			{:else if hasEnoughHours}
				<!-- shipping is paused for now (lib/shipping.ts), same as the project window -->
				<span class="tk-tip">
					<button
						type="button"
						class="tk-button--grass ship-button"
						disabled
						aria-describedby="ship-soon-{project.projectId}"
					>
						{status === 'rejected' ? 're-ship it!' : 'ship it!'}
					</button>
					<span class="tk-tooltip" role="tooltip" id="ship-soon-{project.projectId}">coming soon!</span>
				</span>
			{:else}
				<p class="tk-muted ship-note">track 3 hours to ship</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* the whole tile lifts on hover, like when it was one link */
	.tile:hover {
		transform: translate(3px, -3px);
	}

	.main {
		flex: 1;
		display: flex;
		flex-direction: column;
		color: inherit;
		text-decoration: none;
	}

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

	.ship {
		padding: 0 20px 18px;
	}

	/* no shadow copy, and lined up with the tile's text */
	.ship-button {
		--box-shadow: 0 0 0 transparent;
		text-shadow: none;
		margin: 0;
	}

	.ship-note {
		margin: 0;
		font-size: 18px;
	}
</style>
