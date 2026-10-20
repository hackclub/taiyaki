interface PollOptions {
	/** Run `fn` immediately when the tab becomes visible again (default true). */
	catchUp?: boolean;
}

/**
 * A setInterval that stays quiet when it can: the timer is stopped entirely
 * while the tab is hidden, with a catch-up call when it returns so stale UI
 * corrects instantly. Client-side only. Returns a dispose function, usable
 * directly as an onMount / $effect cleanup.
 */
export function pollWhileVisible(
	fn: () => void,
	baseMs: number,
	opts: PollOptions = {},
): () => void {
	const { catchUp = true } = opts;
	let id: ReturnType<typeof setInterval> | null = null;

	function stop() {
		if (id !== null) {
			clearInterval(id);
			id = null;
		}
	}

	function start() {
		stop();
		if (document.hidden) return;
		id = setInterval(fn, baseMs);
	}

	function onVisibility() {
		if (document.hidden) {
			stop();
		} else {
			if (catchUp) fn();
			start();
		}
	}

	start();
	document.addEventListener('visibilitychange', onVisibility);

	return () => {
		document.removeEventListener('visibilitychange', onVisibility);
		stop();
	};
}
