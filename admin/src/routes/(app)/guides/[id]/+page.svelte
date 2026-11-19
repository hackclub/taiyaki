<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { Button } from '#lib/components/index.ts';
	import GuideForm, { type GuideFormState } from '../GuideForm.svelte';

	const id = Number(page.params.id);

	let loading = $state(true);
	let notFound = $state(false);
	let form = $state<GuideFormState>({ title: '', summary: '', body: '', isActive: true });

	let saving = $state(false);
	let deleting = $state(false);
	let confirmingDelete = $state(false);
	let formError = $state('');
	let formSuccess = $state('');

	const isFormValid = $derived(!!form.title.trim() && !!form.body.trim());

	onMount(async () => {
		const { data } = await api.GET('/api/help/admin/guides/{id}', { params: { path: { id } } });
		if (!data) notFound = true;
		else form = { title: data.title, summary: data.summary ?? '', body: data.body, isActive: data.isActive };
		loading = false;
	});

	async function save() {
		saving = true;
		formError = '';
		formSuccess = '';
		const { error } = await api.PUT('/api/help/admin/guides/{id}', {
			params: { path: { id } },
			body: form,
		});
		saving = false;
		if (error) {
			formError = (error as { message?: string })?.message ?? 'Could not save';
			return;
		}
		formSuccess = 'Saved.';
	}

	async function remove() {
		deleting = true;
		formError = '';
		const { error } = await api.DELETE('/api/help/admin/guides/{id}', { params: { path: { id } } });
		deleting = false;
		if (error) {
			formError = 'Could not delete';
			return;
		}
		goto(resolve('guides'));
	}
</script>

<div class="p-6">
	<div class="mx-auto max-w-4xl space-y-6">
		<a href={resolve('guides')} class="text-xs text-ds-text-secondary hover:text-ds-text">&larr; Back to guides</a>

		{#if loading}
			<p class="text-sm text-ds-text-secondary">Loading...</p>
		{:else if notFound}
			<p class="text-sm text-ds-red">Guide not found.</p>
		{:else}
			<section class="space-y-4">
				<h2 class="text-2xl font-semibold text-ds-text">Edit guide</h2>

				<div class="rounded-lg border border-ds-border bg-ds-surface p-6 backdrop-blur">
					<GuideForm bind:form />

					<div class="flex flex-wrap items-center gap-3 pt-4">
						<Button variant="approve" onclick={save} disabled={saving || !isFormValid}>
							{saving ? 'Saving...' : 'Save changes'}
						</Button>
						<Button variant="ghost" onclick={() => goto(resolve('guides'))}>Back</Button>

						{#if confirmingDelete}
							<Button variant="reject" onclick={remove} disabled={deleting}>
								{deleting ? 'Deleting...' : 'Confirm delete'}
							</Button>
							<Button variant="ghost" onclick={() => (confirmingDelete = false)}>Keep</Button>
						{:else}
							<Button variant="reject" onclick={() => (confirmingDelete = true)}>Delete</Button>
						{/if}

						{#if formError}
							<span class="text-sm text-ds-red">{formError}</span>
						{/if}
						{#if formSuccess}
							<span class="text-sm text-ds-green">{formSuccess}</span>
						{/if}
					</div>
				</div>
			</section>
		{/if}
	</div>
</div>
