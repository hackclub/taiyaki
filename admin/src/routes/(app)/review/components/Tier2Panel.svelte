<script lang="ts">
	import { untrack } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { errorMessage } from '#lib/errors.ts';
	import { fraudResultLabel } from '#lib/fraud-result.ts';
	import { toast } from '#lib/toastStore.ts';
	import { timeAgo, formatDate } from '../utils';

	type Tier2Detail = components['schemas']['Tier2DetailResponse'];

	interface Props {
		submissionId: number;
		/** Called after tier 2 decides, with the ship's new status. */
		onDecided: (approvalStatus: 'pending' | 'approved' | 'rejected') => void;
	}

	let { submissionId, onDecided }: Props = $props();

	let detail = $state<Tier2Detail | null>(null);
	let loading = $state(true);
	let loadError = $state<string | null>(null);

	// Decision form
	let hours = $state<number | null>(null);
	let note = $state('');
	let rejectFeedback = $state('');
	let rejectEmail = $state(true);
	let mode = $state<'approve' | 'reject'>('approve');
	let submitting = $state(false);
	let decided = $state(false);

	// Justification: generated from the hours and note, and follows them until
	// the reviewer edits it. An edited text is sent to Airtable as written.
	let justification = $state('');
	let generated = $state('');
	let previewing = $state(false);
	let edited = $derived(justification.trim() !== generated.trim());
	// Lines Hack Club needs for payout (from the backend), each with text after.
	let missingLines = $derived.by(() => {
		if (!detail) return [];
		const lines = justification.split('\n').map((line) => line.trim());
		return detail.requiredJustificationLines.filter(
			(prefix) => !lines.some((line) => line.startsWith(prefix) && line.slice(prefix.length).trim() !== ''),
		);
	});

	async function load(id: number) {
		loading = true;
		loadError = null;
		detail = null;
		decided = false;
		const { data, error } = await api.GET('/api/reviewer/submissions/{id}/tier2', {
			params: { path: { id } },
		});
		loading = false;
		if (error || !data) {
			loadError = errorMessage(error, "Couldn't load the tier 2 details");
			return;
		}
		detail = data;
		hours = data.payout.payableHours;
		note = '';
		rejectFeedback = '';
		generated = data.justificationPreview;
		justification = data.justificationPreview;
	}

	$effect(() => {
		load(submissionId);
	});

	// Regenerate the justification when the hours or note change. The text
	// box follows only while it hasn't been edited; "Reset" brings it back.
	let previewSeq = 0;
	$effect(() => {
		const typedHours = hours;
		const typedNote = note.trim();
		if (!untrack(() => detail) || typedHours == null || !Number.isFinite(typedHours) || typedHours < 0) return;
		const seq = ++previewSeq;
		const timer = setTimeout(async () => {
			previewing = true;
			const { data } = await api.POST('/api/reviewer/submissions/{id}/tier2/preview', {
				params: { path: { id: submissionId } },
				body: { approvedHours: typedHours, ...(typedNote ? { note: typedNote } : {}) },
			});
			if (seq !== previewSeq) return;
			previewing = false;
			if (!data) return;
			const followed = untrack(() => justification.trim() === generated.trim());
			generated = data.justification;
			if (followed) justification = data.justification;
		}, 400);
		return () => clearTimeout(timer);
	});

	function resetJustification() {
		justification = generated;
	}

	const fmt = (h: number | null | undefined) => (h == null ? '—' : `${Math.round(h * 100) / 100}h`);

	let overCap = $derived(
		detail != null && hours != null && hours > detail.payout.payableHours + 0.005,
	);
	let hoursProblem = $derived.by(() => {
		if (!detail) return null;
		if (hours == null || !Number.isFinite(hours) || hours < 0) return 'Enter the hours to pay (0 or more).';
		if (overCap && !detail.canExceedCap) return `Hours can't go above ${fmt(detail.payout.payableHours)}.`;
		if (overCap && !note.trim()) return "Add a note saying why this pays more than the ship's Hackatime hours allow.";
		return null;
	});
	let newHours = $derived(
		detail && hours != null ? Math.max(0, Math.round((hours - detail.payout.priorPaidHours) * 100) / 100) : 0,
	);

	async function approve() {
		if (!detail || hoursProblem || missingLines.length > 0) return;
		submitting = true;
		try {
			const { data, error } = await api.POST('/api/reviewer/submissions/{id}/tier2/approve', {
				params: { path: { id: submissionId } },
				body: {
					approvedHours: hours as number,
					...(note.trim() ? { note: note.trim() } : {}),
					...(edited ? { justification: justification.trim() } : {}),
				},
			});
			if (error || !data) throw new Error(errorMessage(error, 'Tier 2 approval failed'));
			decided = true;
			toast.success(
				data.approvalStatus === 'approved'
					? `Approved and paid: ${fmt(data.approvedHours)} in total`
					: 'Tier 2 approved, but the ship is still pending. Reload to check it.',
			);
			onDecided(data.approvalStatus);
		} catch (e) {
			toast.error(errorMessage(e, 'Tier 2 approval failed'));
		} finally {
			submitting = false;
		}
	}

	async function reject() {
		if (!detail || !rejectFeedback.trim()) return;
		submitting = true;
		try {
			const { data, error } = await api.POST('/api/reviewer/submissions/{id}/tier2/reject', {
				params: { path: { id: submissionId } },
				body: {
					userFeedback: rejectFeedback.trim(),
					sendEmail: rejectEmail,
					...(note.trim() ? { note: note.trim() } : {}),
				},
			});
			if (error || !data) throw new Error(errorMessage(error, 'Tier 2 rejection failed'));
			decided = true;
			toast.success('Rejected at tier 2. The user has been told.');
			onDecided(data.approvalStatus);
		} catch (e) {
			toast.error(errorMessage(e, 'Tier 2 rejection failed'));
		} finally {
			submitting = false;
		}
	}

	const inputClass =
		'w-full bg-rv-surface border border-rv-border rounded-md p-2.5 text-rv-text font-inherit text-[13px] resize-vertical min-h-[60px] focus:outline-none focus:border-rv-accent';
	const sectionTitle = 'text-[11px] uppercase tracking-wider font-semibold text-rv-dim mb-2';
</script>

<div class="h-full overflow-y-auto bg-rv-bg p-5 space-y-5">
	{#if loading}
		<p class="text-sm text-rv-dim">Loading tier 2 details…</p>
	{:else if loadError}
		<p class="text-sm text-rv-red">{loadError}</p>
	{:else if detail}
		<div class="rounded-md border border-teal-500/60 bg-teal-500/10 px-3 py-2 text-xs leading-relaxed text-rv-text">
			<strong class="text-teal-600">Tier 2: last check before payout.</strong>
			A reviewer approved this and Robert didn't reject it. Approving pays at most what Hackatime tracked
			for this ship, minus anything the fraud reviewer deducted.
		</div>

		{#if detail.warnings.length > 0}
			<div class="rounded-md border border-amber-500/60 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200 space-y-1">
				{#each detail.warnings as warning, i (i)}
					<p class="m-0">⚠ {warning}</p>
				{/each}
			</div>
		{/if}

		<section>
			<h3 class={sectionTitle}>Hours</h3>
			<table class="w-full text-[13px] border border-rv-border rounded-md overflow-hidden">
				<tbody class="divide-y divide-rv-border">
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Tracked on Hackatime at ship</td>
						<td class="px-3 py-1.5 text-right font-medium">
							{fmt(detail.shipped.trackedHours)}
							{#if detail.shipped.priorTrackedHours != null}
								<span class="text-rv-dim font-normal">(+{fmt(detail.shipped.newTrackedHours)} since last approved ship)</span>
							{/if}
						</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Reviewer approved (total)</td>
						<td class="px-3 py-1.5 text-right font-medium">{fmt(detail.payout.reviewerApprovedHours)}</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Tracked on Hackatime for this ship</td>
						<td class="px-3 py-1.5 text-right font-medium">{fmt(detail.payout.trackedHours)}</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Robert's own count (for comparison only)</td>
						<td class="px-3 py-1.5 text-right text-rv-dim">{fmt(detail.payout.creditedHours)}</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Fraud reviewer deducted (deflateHours)</td>
						<td class="px-3 py-1.5 text-right font-medium">{fmt(detail.payout.deflateHours ?? 0)}</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Already paid on earlier ships</td>
						<td class="px-3 py-1.5 text-right font-medium">{fmt(detail.payout.priorPaidHours)}</td>
					</tr>
					<tr>
						<td class="px-3 py-1.5 text-rv-dim">Most this can pay in total (already paid + this ship)</td>
						<td class="px-3 py-1.5 text-right font-medium">{detail.payout.capHours == null ? 'No cap (Hackatime hours unknown)' : fmt(detail.payout.capHours)}</td>
					</tr>
					<tr class="bg-teal-500/10">
						<td class="px-3 py-1.5 font-semibold">Pays (total)</td>
						<td class="px-3 py-1.5 text-right font-semibold">
							{fmt(detail.payout.payableHours)}
							<span class="text-rv-dim font-normal">(+{fmt(detail.payout.newHoursThisShip)} to the balance)</span>
						</td>
					</tr>
					{#if detail.payout.heldBackHours > 0}
						<tr class="bg-amber-500/10">
							<td class="px-3 py-1.5 text-amber-700 dark:text-amber-300">Not paid (over the most this can pay)</td>
							<td class="px-3 py-1.5 text-right font-medium text-amber-700 dark:text-amber-300">{fmt(detail.payout.heldBackHours)}</td>
						</tr>
					{/if}
				</tbody>
			</table>
		</section>

		<section>
			<h3 class={sectionTitle}>Robert</h3>
			<div class="rounded-md border border-rv-border bg-rv-surface p-3 text-[13px] space-y-2">
				<p class="m-0">
					<span class="font-semibold">{fraudResultLabel(detail.robert.reviewResult) ?? 'No result'}</span>
					{#if detail.robert.reviewedAt}
						<span class="text-rv-dim">
							· reviewed
							<span class="border-b border-dotted border-rv-dim cursor-default" title={formatDate(detail.robert.reviewedAt)}>{timeAgo(detail.robert.reviewedAt)}</span>
						</span>
					{/if}
				</p>
				{#if detail.robert.justification}
					<p class="m-0 whitespace-pre-line wrap-break-word">{detail.robert.justification}</p>
				{:else}
					<p class="m-0 text-rv-dim">No note from the fraud reviewer.</p>
				{/if}
				{#if detail.robert.outcomeStatus}
					<p class="m-0 text-rv-dim">
						Outcome already recorded in Robert: <span class="font-medium text-rv-text">{detail.robert.outcomeStatus}</span>{#if detail.robert.outcomeReason}, "{detail.robert.outcomeReason}"{/if}
					</p>
				{/if}
			</div>
		</section>

		<section>
			<h3 class={sectionTitle}>Reviewer</h3>
			<div class="rounded-md border border-rv-border bg-rv-surface p-3 text-[13px] space-y-1">
				<p class="m-0">
					<span class="font-semibold">{detail.reviewer.name ?? 'Unknown'}</span>
					{#if detail.reviewer.reviewedAt}
						<span class="text-rv-dim">· {timeAgo(detail.reviewer.reviewedAt)}</span>
					{/if}
					{#if detail.reviewedByYou}
						<span class="text-rv-dim">(you)</span>
					{/if}
				</p>
				{#if detail.reviewer.userFeedback}
					<p class="m-0 text-rv-dim">Told the user: <span class="text-rv-text whitespace-pre-line">{detail.reviewer.userFeedback}</span></p>
				{/if}
			</div>
		</section>

		<section>
			<div class="flex items-center justify-between gap-2 mb-2">
				<h3 class="{sectionTitle} mb-0!">Justification Airtable will get</h3>
				{#if edited}
					<button
						type="button"
						class="px-2.5 py-1 rounded-md text-[11px] font-semibold font-inherit cursor-pointer border border-rv-border bg-transparent text-rv-dim hover:text-rv-text hover:border-rv-accent transition-colors"
						onclick={resetJustification}
					>
						Reset to generated
					</button>
				{/if}
			</div>
			<label for="tier2-justification" class="sr-only">Justification Airtable will get</label>
			<textarea
				id="tier2-justification"
				bind:value={justification}
				rows="16"
				maxlength="20000"
				class="w-full rounded-md border bg-rv-surface p-3 text-[12px] leading-relaxed text-rv-text font-mono resize-y focus:outline-none {missingLines.length > 0 ? 'border-rv-red' : 'border-rv-border focus:border-rv-accent'}"
			></textarea>
			<p class="mt-1 mb-0 text-[11px] text-rv-dim">
				{#if edited}
					Edited: Airtable gets this text as you wrote it. Changing the hours or note won't update it; use Reset to regenerate.
				{:else}
					Generated from the hours and note below, and updates with them. Edit it if anything needs saying differently.
				{/if}
				{#if previewing}<span class="italic"> Updating…</span>{/if}
			</p>
			{#if missingLines.length > 0}
				<p class="mt-1 mb-0 text-xs text-rv-red">
					Keep these lines, Hack Club needs them to pay out: {missingLines.map((line) => `"${line} …"`).join(', ')}
				</p>
			{/if}
		</section>

		<section>
			<h3 class={sectionTitle}>Airtable record</h3>
			<table class="w-full table-fixed text-[12px] border border-rv-border rounded-md overflow-hidden">
				<tbody class="divide-y divide-rv-border">
					{#each detail.airtablePreview.filter((f) => !f.field.includes('Justification')) as row (row.field)}
						<tr>
							<td class="px-3 py-1 text-rv-dim align-top w-2/5">{row.field}</td>
							<td class="px-3 py-1 break-all {row.masked ? 'italic text-rv-dim' : ''}">{row.value || '—'}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if detail.airtablePreview.some((f) => f.masked)}
				<p class="mt-1 mb-0 text-[11px] text-rv-dim">Email, birthday and address are only shown to admins.</p>
			{/if}
		</section>

		<section class="pt-3 border-t border-rv-border space-y-3">
			<div class="flex gap-2">
				<button
					class="flex-1 py-2 rounded-md text-[13px] font-semibold font-inherit cursor-pointer border transition-colors {mode === 'approve' ? 'bg-rv-green text-white border-rv-green' : 'bg-transparent text-rv-dim border-rv-border hover:text-rv-text'}"
					onclick={() => (mode = 'approve')}
				>
					Approve &amp; pay
				</button>
				<button
					class="flex-1 py-2 rounded-md text-[13px] font-semibold font-inherit cursor-pointer border transition-colors {mode === 'reject' ? 'bg-rv-red text-white border-rv-red' : 'bg-transparent text-rv-dim border-rv-border hover:text-rv-text'}"
					onclick={() => (mode = 'reject')}
				>
					Reject
				</button>
			</div>

			{#if mode === 'approve'}
				<div>
					<label for="tier2-hours" class="block text-xs font-semibold text-rv-dim mb-1">
						Hours to pay (total for the project)
						<span class="font-normal italic">
							{detail.canExceedCap ? '— admins may go higher, with a note' : `— up to ${fmt(detail.payout.payableHours)}`}
						</span>
					</label>
					<div class="flex items-center gap-2">
						<input
							id="tier2-hours"
							type="number"
							step="0.01"
							min="0"
							max={detail.canExceedCap ? undefined : detail.payout.payableHours}
							bind:value={hours}
							class="w-[110px] bg-rv-surface border rounded-md p-2.5 text-rv-text text-[13px] font-semibold focus:outline-none {hoursProblem ? 'border-rv-red' : 'border-rv-border focus:border-rv-accent'}"
						/>
						<span class="text-xs text-rv-dim">adds {fmt(newHours)} to the user's balance</span>
					</div>
					{#if hoursProblem}
						<p class="mt-1 mb-0 text-xs text-rv-red">{hoursProblem}</p>
					{/if}
				</div>
			{:else}
				<div>
					<label for="tier2-feedback" class="block text-xs font-semibold text-rv-dim mb-1">What to tell the user</label>
					<textarea id="tier2-feedback" bind:value={rejectFeedback} maxlength="500" class={inputClass}></textarea>
					<label class="mt-1 flex items-center gap-1.5 text-xs text-rv-dim">
						<input type="checkbox" bind:checked={rejectEmail} /> Email them too
					</label>
				</div>
			{/if}

			<div>
				<label for="tier2-note" class="block text-xs font-semibold text-rv-dim mb-1">
					Note
					<span class="font-normal italic">{mode === 'approve' ? '(added to the justification in Airtable)' : '(internal)'}</span>
				</label>
				<textarea id="tier2-note" bind:value={note} maxlength="2000" class={inputClass}></textarea>
			</div>

			<div class="flex justify-end">
				{#if mode === 'approve'}
					<button
						class="px-[18px] py-[7px] rounded-md text-[13px] font-semibold font-inherit cursor-pointer border transition-all duration-150 bg-rv-green text-white border-rv-green disabled:opacity-50 disabled:cursor-not-allowed"
						disabled={submitting || decided || !!hoursProblem || missingLines.length > 0}
						onclick={approve}
					>
						{submitting ? 'Paying…' : `Approve & pay ${fmt(hours)}`}
					</button>
				{:else}
					<button
						class="px-[18px] py-[7px] rounded-md text-[13px] font-semibold font-inherit cursor-pointer border transition-all duration-150 bg-rv-red text-white border-rv-red disabled:opacity-50 disabled:cursor-not-allowed"
						disabled={submitting || decided || !rejectFeedback.trim()}
						onclick={reject}
					>
						{submitting ? 'Rejecting…' : 'Reject'}
					</button>
				{/if}
			</div>
		</section>
	{/if}
</div>
