<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/index.ts';
	import { Button } from '#lib/components/index.ts';
	import GuideForm, { type GuideFormState } from '../GuideForm.svelte';

	let form = $state<GuideFormState>({ title: '', summary: '', body: '', isActive: true });
	let saving = $state(false);
	let formError = $state('');

	const isFormValid = $derived(!!form.title.trim() && !!form.body.trim());

	async function create() {
		saving = true;
		formError = '';
		const { data, error } = await api.POST('/api/help/admin/guides', { body: form });
		saving = false;
		if (error || !data) {
			formError = (error as { message?: string })?.message ?? 'Could not create the guide';
			return;
		}
		goto(resolve('guides'));
	}
</script>

<div class="p-6">
	<div class="mx-auto max-w-4xl space-y-6">
		<a href={resolve('guides')} class="text-xs text-ds-text-secondary hover:text-ds-text">&larr; Back to guides</a>

		<section class="space-y-4">
			<h2 class="text-2xl font-semibold text-ds-text">New guide</h2>

			<div class="rounded-lg border border-ds-border bg-ds-surface p-6 backdrop-blur">
				<GuideForm bind:form />

				<div class="flex flex-wrap items-center gap-3 pt-4">
					<Button variant="approve" onclick={create} disabled={saving || !isFormValid}>
						{saving ? 'Creating...' : 'Create guide'}
					</Button>
					<Button variant="ghost" onclick={() => goto(resolve('guides'))}>Cancel</Button>
					{#if formError}
						<span class="text-sm text-ds-red">{formError}</span>
					{/if}
				</div>
			</div>
		</section>
	</div>
</div>
