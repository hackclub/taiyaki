<script lang="ts" module>
	// pending: typed, waiting for a pause before checking
	// invalid: a typo (no https://, not a link); can't be skipped
	// unreachable: the backend couldn't load it; the student can skip that
	export type UrlStatus = 'idle' | 'pending' | 'invalid' | 'checking' | 'ok' | 'unreachable';
</script>

<script lang="ts">
	import { api } from '#lib/api/index.ts';
	import { urlFormatError, type UrlKind } from '#lib/urlCheck.ts';

	interface Props {
		label: string;
		value: string;
		status?: UrlStatus;
		kind?: UrlKind;
		placeholder?: string;
		// required but left empty
		missing?: boolean;
		// the student chose to skip the reachability check
		skipped?: boolean;
		// shown under the field when there's nothing more pressing to say
		hint?: string | null;
		oninput?: () => void;
	}

	let {
		label,
		value = $bindable(''),
		status = $bindable('idle'),
		kind = 'url',
		placeholder,
		missing = false,
		skipped = false,
		hint = null,
		oninput,
	}: Props = $props();

	let message = $state<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let latest = 0;
	let first = true;

	async function check(raw: string) {
		clearTimeout(timer);
		const run = ++latest;
		const url = raw.trim();

		if (!url) {
			status = 'idle';
			message = null;
			return;
		}
		const typo = urlFormatError(url, kind);
		if (typo) {
			status = 'invalid';
			message = typo;
			return;
		}

		status = 'checking';
		message = null;
		try {
			const { data } = await api.GET('/api/utils/check-url', {
				params: { query: kind === 'repo' ? { url, type: 'repo' } : { url } },
			});
			if (run !== latest) return;
			if (data?.ok) {
				status = 'ok';
				message = null;
			} else {
				status = 'unreachable';
				message =
					data?.error ||
					(data?.status ? `That link returned an error (HTTP ${data.status}).` : "We couldn't check that link right now.");
			}
		} catch {
			if (run !== latest) return;
			status = 'unreachable';
			message = "We couldn't reach that link. Make sure it's right and public.";
		}
	}

	// Re-check whenever the value changes, typed or filled in for you. The first
	// value (from the saved project) is checked straight away; edits wait for a
	// pause so nothing nags mid-word.
	$effect(() => {
		const v = value;
		if (first) {
			first = false;
			check(v);
			return;
		}
		latest++;
		status = v.trim() ? 'pending' : 'idle';
		message = null;
		clearTimeout(timer);
		timer = setTimeout(() => check(v), 600);
		return () => clearTimeout(timer);
	});
</script>

<div class="url-field">
	<label>
		{label}
		<input
			type="url"
			{placeholder}
			bind:value
			aria-invalid={missing || status === 'invalid' || (status === 'unreachable' && !skipped)}
			onblur={() => {
				if (status === 'pending') check(value);
			}}
			oninput={() => oninput?.()}
		/>
	</label>
	{#if status === 'checking'}
		<p class="note tk-muted">checking link…</p>
	{:else if status === 'invalid' && message}
		<p class="note err">{message}</p>
	{:else if status === 'unreachable' && message}
		<p class="note" class:err={!skipped} class:tk-muted={skipped}>
			{message}{skipped ? ' (check skipped)' : ''}
		</p>
	{:else if hint}
		<p class="note tk-muted">{hint}</p>
	{/if}
</div>

<style>
	.url-field label {
		display: block;
	}

	/* sits tucked under its field */
	.note {
		margin: -8px 0 8px 12px;
		font-size: 17px;
		line-height: 1.3;
	}

	.err {
		color: var(--danger);
		font-style: italic;
	}
</style>
