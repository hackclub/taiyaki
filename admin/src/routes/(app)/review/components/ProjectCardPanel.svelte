<script lang="ts">
	interface ProjectCardContent {
		description: string | null;
		screenshotUrl: string | null;
		demoUrl: string | null;
		codeUrl: string | null;
	}

	interface Props {
		projectTitle: string | null;
		projectDescription: string | null;
		screenshotUrl: string | null;
		projectType: string;
		demoUrl: string | null;
		codeUrl: string | null;
		readmeUrl: string | null;
		onSave?: (content: ProjectCardContent) => Promise<void>;
		readOnly?: boolean;
	}

	let {
		projectTitle,
		projectDescription,
		screenshotUrl,
		projectType,
		demoUrl,
		codeUrl,
		readmeUrl,
		onSave,
		readOnly = false,
	}: Props = $props();

	let editing = $state(false);
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let draft = $state({ description: '', screenshotUrl: '', demoUrl: '', codeUrl: '' });

	function startEditing() {
		draft = {
			description: projectDescription ?? '',
			screenshotUrl: screenshotUrl ?? '',
			demoUrl: demoUrl ?? '',
			codeUrl: codeUrl ?? '',
		};
		saveError = null;
		editing = true;
	}

	async function save() {
		if (!onSave || saving) return;
		saving = true;
		saveError = null;
		try {
			await onSave({
				description: draft.description.trim() || null,
				screenshotUrl: draft.screenshotUrl.trim() || null,
				demoUrl: draft.demoUrl.trim() || null,
				codeUrl: draft.codeUrl.trim() || null,
			});
			editing = false;
		} catch (e) {
			saveError = e instanceof Error ? e.message : 'Could not save changes.';
		} finally {
			saving = false;
		}
	}

	const typeLabels: Record<string, string> = {
		game: 'Game',
		website: 'Website',
		mobile_app: 'Mobile App',
		desktop_app: 'Desktop App',
		cli_tool: 'CLI Tool',
		hardware: 'Hardware',
		other: 'Other',
	};

	function displayType(type: string): string {
		return typeLabels[type] ?? type;
	}
</script>

<div class="h-full flex flex-col overflow-y-auto bg-rv-bg p-6 gap-5">
	{#if onSave && !readOnly && !editing}
		<div class="flex justify-end shrink-0">
			<button
				type="button"
				class="px-3 py-1.5 rounded-md text-xs font-semibold border border-rv-border bg-rv-surface2 text-rv-text hover:border-rv-accent cursor-pointer"
				onclick={startEditing}
			>
				Edit project card
			</button>
		</div>
	{/if}

	{#if editing}
		<form
			class="shrink-0 flex flex-col gap-3 p-4 rounded-lg border border-rv-border bg-rv-surface2"
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<div class="grid grid-cols-2 gap-3">
				<label class="flex flex-col gap-1 text-xs font-semibold text-rv-dim">
					Demo link
					<input
						type="url"
						bind:value={draft.demoUrl}
						placeholder="https://…"
						class="w-full bg-rv-bg border border-rv-border rounded-md px-2.5 py-1.5 text-sm text-rv-text"
					/>
				</label>
				<label class="flex flex-col gap-1 text-xs font-semibold text-rv-dim">
					Code link
					<input
						type="url"
						bind:value={draft.codeUrl}
						placeholder="https://github.com/…"
						class="w-full bg-rv-bg border border-rv-border rounded-md px-2.5 py-1.5 text-sm text-rv-text"
					/>
				</label>
			</div>
			<label class="flex flex-col gap-1 text-xs font-semibold text-rv-dim">
				Screenshot URL
				<input
					type="url"
					bind:value={draft.screenshotUrl}
					placeholder="https://ca.hackclub.com/…"
					class="w-full bg-rv-bg border border-rv-border rounded-md px-2.5 py-1.5 text-sm text-rv-text"
				/>
			</label>
			<label class="flex flex-col gap-1 text-xs font-semibold text-rv-dim">
				Description
				<textarea
					rows="4"
					bind:value={draft.description}
					class="w-full bg-rv-bg border border-rv-border rounded-md px-2.5 py-1.5 text-sm text-rv-text resize-y"
				></textarea>
			</label>
			{#if saveError}
				<p class="text-xs text-red-500 m-0" role="alert">{saveError}</p>
			{/if}
			<div class="flex gap-2 justify-end">
				<button
					type="button"
					class="px-3 py-1.5 rounded-md text-xs font-semibold border border-rv-border bg-rv-surface text-rv-text hover:border-rv-accent cursor-pointer disabled:opacity-50"
					onclick={() => (editing = false)}
					disabled={saving}
				>
					Cancel
				</button>
				<button
					type="submit"
					class="px-3 py-1.5 rounded-md text-xs font-semibold border border-rv-accent bg-rv-tag-bg text-rv-accent hover:bg-rv-accent hover:text-rv-bg cursor-pointer disabled:opacity-50"
					disabled={saving}
				>
					{saving ? 'Saving…' : 'Save'}
				</button>
			</div>
		</form>
	{/if}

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
			<p class="text-base text-rv-dim m-0 leading-relaxed whitespace-pre-wrap">
				{projectDescription}
			</p>
		{:else}
			<p class="text-base text-rv-dim italic m-0">No description provided.</p>
		{/if}
	</div>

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
