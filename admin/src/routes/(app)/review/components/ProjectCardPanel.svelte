<script lang="ts">
	import DescriptionMarkdown from '#lib/components/DescriptionMarkdown.svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { toast } from '#lib/toastStore.ts';

	type ProjectDetails = components['schemas']['ProjectDetailsResponse'];
	type ManifestSubmission = components['schemas']['ManifestSubmissionResponse'];

	interface Props {
		submissionId: number;
		projectTitle: string | null;
		projectDescription: string | null;
		noteForReviewer?: string | null;
		screenshotUrl: string | null;
		projectType: string;
		demoUrl: string | null;
		codeUrl: string | null;
		readmeUrl: string | null;
		readOnly?: boolean;
		onUpdated?: (details: ProjectDetails) => void;
		userManifestSubmissions?: ManifestSubmission[];
		userManifestLoading?: boolean;
	}

	let {
		submissionId,
		projectTitle,
		projectDescription,
		noteForReviewer = null,
		screenshotUrl,
		projectType,
		demoUrl,
		codeUrl,
		readmeUrl,
		readOnly = false,
		onUpdated,
		userManifestSubmissions = undefined,
		userManifestLoading = false,
	}: Props = $props();

	const typeLabels: Record<string, string> = {
		game: 'Game',
		website: 'Website',
		mobile_app: 'Mobile App',
		desktop_app: 'Desktop App',
		cli_tool: 'CLI Tool',
		hardware: 'Hardware',
		other: 'Other',
	};

	const PROGRAM_START_MS = Date.parse('2026-10-01T00:00:00Z');
	const otherUserManifestSubmissions = $derived(
		(userManifestSubmissions ?? []).filter((s) => {
			if ((s.yswsName ?? '').toLowerCase() === 'taiyaki') return false;
			if (s.approvedAt) {
				const approved = Date.parse(s.approvedAt);
				if (Number.isFinite(approved) && approved < PROGRAM_START_MS) return false;
			}
			return true;
		}),
	);

	function fmtDate(iso: string | null): string {
		if (!iso) return '';
		try {
			return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
		} catch {
			return '';
		}
	}

	const inputClass =
		'w-full bg-rv-surface border border-rv-border rounded-md px-2.5 py-2 text-rv-text text-[13px] focus:outline-none focus:border-rv-accent';
	const labelClass = 'block text-[11px] uppercase tracking-[0.8px] text-rv-dim font-semibold mb-1';
	const editBtnClass =
		'bg-rv-surface2 border border-rv-border text-rv-dim px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer hover:text-rv-text hover:border-rv-accent';
	const saveBtnClass =
		'bg-rv-accent border border-rv-accent text-rv-bg px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed';
	const cancelBtnClass =
		'bg-transparent border border-rv-border text-rv-dim px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer hover:text-rv-text disabled:opacity-50 disabled:cursor-not-allowed';

	let editing = $state(false);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let form = $state({
		description: '',
		screenshotUrl: '',
		playableUrl: '',
		repoUrl: '',
	});

	function displayType(type: string): string {
		return typeLabels[type] ?? type;
	}

	function startEditing() {
		form = {
			description: projectDescription ?? '',
			screenshotUrl: screenshotUrl ?? '',
			playableUrl: demoUrl ?? '',
			repoUrl: codeUrl ?? '',
		};
		saveError = null;
		editing = true;
	}

	async function saveDetails() {
		saving = true;
		saveError = null;
		try {
			const { data, error } = await api.PUT(
				'/api/reviewer/submissions/{id}/project-details',
				{
					params: { path: { id: submissionId } },
					body: {
						description: form.description.trim() || null,
						screenshotUrl: form.screenshotUrl.trim() || null,
						playableUrl: form.playableUrl.trim() || null,
						repoUrl: form.repoUrl.trim() || null,
					},
				},
			);
			if (error || !data) {
				throw new Error(errorMessage(error, 'Failed to save project details'));
			}
			onUpdated?.(data);
			editing = false;
			toast.success('Project details saved');
		} catch (err) {
			saveError = errorMessage(err, 'Failed to save project details');
		} finally {
			saving = false;
		}
	}
</script>

<div class="h-full flex flex-col overflow-y-auto bg-rv-bg p-6 gap-5">
	<div class="flex items-center justify-between shrink-0">
		<span class="text-[11px] uppercase tracking-[0.8px] text-rv-dim font-semibold">Project Card</span>
		{#if !readOnly && !editing}
			<button class={editBtnClass} onclick={startEditing}>Edit details</button>
		{/if}
	</div>

	{#if editing}
		<div class="flex flex-col gap-3">
			<div>
				<label class={labelClass} for="review-project-description">Description</label>
				<textarea
					id="review-project-description"
					class="{inputClass} resize-y min-h-24"
					bind:value={form.description}
					maxlength={500}
				></textarea>
			</div>
			<div>
				<label class={labelClass} for="review-project-screenshot">Screenshot URL (Hack Club CDN)</label>
				<input
					id="review-project-screenshot"
					class={inputClass}
					bind:value={form.screenshotUrl}
					placeholder="https://cdn.hackclub.com/..."
				/>
			</div>
			<div>
				<label class={labelClass} for="review-project-demo">Demo URL (playable)</label>
				<input id="review-project-demo" class={inputClass} bind:value={form.playableUrl} />
			</div>
			<div>
				<label class={labelClass} for="review-project-code">Code URL (GitHub)</label>
				<input id="review-project-code" class={inputClass} bind:value={form.repoUrl} />
			</div>
			<div class="flex items-center gap-2">
				<button class={saveBtnClass} onclick={saveDetails} disabled={saving}>
					{saving ? 'Saving…' : 'Save'}
				</button>
				<button
					class={cancelBtnClass}
					onclick={() => { editing = false; saveError = null; }}
					disabled={saving}
				>
					Cancel
				</button>
				{#if saveError}
					<span class="text-[11px] text-rv-red truncate">{saveError}</span>
				{/if}
			</div>
		</div>
	{:else}
		<!-- Screenshot fills available space -->
		{#if screenshotUrl}
			<div class="flex-1 min-h-40 border border-rv-border rounded-lg overflow-hidden bg-rv-surface">
				<img
					class="w-full h-full object-contain bg-rv-surface2 block"
					src={screenshotUrl}
					alt="{projectTitle ?? 'Project'} screenshot"
					decoding="async"
				/>
			</div>
		{:else}
			<div class="flex-1 min-h-24 border border-rv-border rounded-lg overflow-hidden bg-rv-surface2 flex items-center justify-center text-rv-dim text-sm">
				No screenshot
			</div>
		{/if}

		<!-- Title + type badge -->
		<div class="shrink-0">
			<div class="flex items-center gap-3 mb-2">
				<h2 class="text-2xl font-bold m-0 leading-tight">
					{projectTitle ?? 'Untitled Project'}
				</h2>
				<span class="shrink-0 text-xs font-semibold uppercase tracking-wide px-2.5 py-1 rounded bg-rv-surface2 border border-rv-border text-rv-dim">
					{displayType(projectType)}
				</span>
			</div>

			{#if projectDescription}
				<DescriptionMarkdown source={projectDescription} class="text-base text-rv-dim leading-relaxed" />
			{:else}
				<p class="text-base text-rv-dim italic m-0">No description provided.</p>
			{/if}
		</div>

		{#if noteForReviewer}
			<div class="shrink-0 border border-rv-accent rounded-lg bg-rv-surface2 px-3.5 py-3">
				<div class="text-[11px] uppercase tracking-[0.8px] text-rv-dim font-semibold mb-1">
					Note from the shipper
				</div>
				<p class="text-sm text-rv-text m-0 leading-relaxed whitespace-pre-wrap break-words">{noteForReviewer}</p>
			</div>
		{/if}

		<!-- Links -->
		{#if demoUrl || codeUrl || readmeUrl}
			<div class="shrink-0 flex flex-col gap-2.5">
				{#if demoUrl}
					{@render LinkRow({ label: 'Demo', url: demoUrl })}
				{/if}
				{#if codeUrl}
					{@render LinkRow({ label: 'Code', url: codeUrl })}
				{/if}
				{#if readmeUrl}
					{@render LinkRow({ label: 'README', url: readmeUrl })}
				{/if}
			</div>
		{/if}

		{#if userManifestLoading || userManifestSubmissions !== undefined}
		<div class="shrink-0 border-t border-rv-border pt-4">
			<div class="text-[11px] uppercase tracking-[0.8px] text-rv-dim font-semibold mb-2">
				Previous YSWS entries by this user
			</div>
			{#if userManifestLoading}
				<div class="text-[12px] text-rv-dim">Looking up…</div>
			{:else if otherUserManifestSubmissions.length === 0}
				<div class="text-[12px] text-rv-dim">No other YSWS entries found for this user.</div>
			{:else}
				<ul class="flex flex-col gap-1.5 list-none p-0 m-0">
					{#each otherUserManifestSubmissions as sub (sub.submissionId)}
						<li class="border border-rv-border rounded-md px-2.5 py-2 bg-rv-surface2">
							<div class="flex items-center justify-between gap-2">
								<span class="text-[12px] font-medium text-rv-text truncate">{sub.yswsName ?? sub.ysws ?? 'Unknown YSWS'}</span>
								<span class={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-sm border ${sub.shipStatus === 'shipped' ? 'border-green-500 text-green-600 bg-green-500/10' : 'border-amber-500 text-amber-600 bg-amber-500/10'}`}>{sub.shipStatus}</span>
							</div>
							<div class="text-[10px] text-rv-dim mt-0.5">
								{#if sub.shipStatus === 'shipped'}
									shipped {sub.approvedAt ? fmtDate(sub.approvedAt) : '—'}{#if sub.hoursShipped != null} · {sub.hoursShipped}h{/if}
								{:else}
									drafted {fmtDate(sub.createdAt)}
								{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</div>
		{/if}
	{/if}
</div>

{#snippet LinkRow({ label, url }: { label: string; url: string })}
	<div class="flex items-center gap-2.5 text-sm">
		<span class="text-rv-dim font-semibold w-16 shrink-0">{label}</span>
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer"
			class="text-rv-blue truncate hover:underline"
		>
			{url}
		</a>
	</div>
{/snippet}
