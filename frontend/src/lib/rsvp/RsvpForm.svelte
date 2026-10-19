<script lang="ts">
	type Status = 'idle' | 'sending' | 'sent' | 'joined' | 'invalid_email' | 'already_rsvped' | 'error';

	// Where did this person come from? ?ref=… (or utm_source) wins, then the referring site.
	function trafficContext() {
		const q = new URLSearchParams(window.location.search);
		return {
			source: q.get('ref') || q.get('source') || q.get('utm_source') || '',
			medium: q.get('utm_medium') || '',
			campaign: q.get('utm_campaign') || '',
			referrer: document.referrer || '',
			landing: window.location.href
		};
	}

	const MESSAGES: Partial<Record<Status, string>> = {
		sent: "you're on the list :D",
		joined: "you're on the list :D check slack!",
		invalid_email: 'hmm, that email looks off',
		already_rsvped: "you're already on the list :D",
		error: 'something broke, try again?'
	};

	let status = $state<Status>('idle');
	let done = $derived(status === 'sent' || status === 'joined');

	async function onsubmit(e: SubmitEvent & { currentTarget: HTMLFormElement }) {
		e.preventDefault();
		if (status === 'sending') return;
		const form = new FormData(e.currentTarget);
		status = 'sending';
		try {
			const res = await fetch('/api/rsvp', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					email: form.get('email'),
					website: form.get('website'), // honeypot
					...trafficContext()
				})
			});
			if (res.ok) status = (await res.json().catch(() => ({}))).slack === 'joined' ? 'joined' : 'sent';
			else {
				const { error } = await res.json().catch(() => ({}));
				status = error === 'invalid_email' || error === 'already_rsvped' ? error : 'error';
			}
		} catch {
			status = 'error';
		}
	}
</script>

<form class="rsvp" {onsubmit}>
	<h2 class="rsvpTitle">RSVP</h2>
	<label class="sr-only" for="email">Email address</label>
	<input
		id="email"
		name="email"
		type="email"
		required
		autocomplete="email"
		placeholder="itsgotime@email.here"
		class="rsvpInput"
		disabled={done}
	/>
	<!-- honeypot: hidden from people, tempting to bots -->
	<input name="website" tabindex="-1" autocomplete="off" class="honeypot" aria-hidden="true" />
	<button type="submit" class="rsvpButton" disabled={status === 'sending' || done}>
		{status === 'sending' ? '...' : done ? 'done!' : 'submit'}
	</button>
	<p class="rsvpStatus" role="status" aria-live="polite">{MESSAGES[status] ?? ''}</p>
</form>
