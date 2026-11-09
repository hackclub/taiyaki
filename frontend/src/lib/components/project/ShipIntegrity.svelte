<script lang="ts">
	import { page } from '$app/state';

	// Shown in a dashboard window; the old /app/projects/[id]/… address redirects there.
	let { projectId }: { projectId: string } = $props();
</script>

<div>
	<h1>Hackatime integrity agreement</h1>

	<p>
		Don't cheat the time tracking system. No bots, no fake key presses, no UI manipulation. If you do, you'll be
		banned from Hackatime and other participating YSWS, events and programs.
	</p>
	<p>By submitting your project to Taiyaki, you agree to the Hackatime integrity agreement.</p>

	<a href={`/app?window=ship&project=${projectId}&step=project`}>Back</a>
	<a href={`/app?window=ship&project=${projectId}&step=finish`}>Agree and continue</a>
</div>
