<script lang="ts">
	import { page } from '$app/state';

	const projectId = $derived(page.params.id!);
</script>

<h1>Hackatime integrity agreement</h1>

<p>
	Don't cheat the time tracking system. No bots, no fake key presses, no UI manipulation. If you do, you'll be
	banned from Hackatime and other participating YSWS, events and programs.
</p>
<p>By submitting your project to Taiyaki, you agree to the Hackatime integrity agreement.</p>

<a href={`/app/projects/${projectId}/ship/project`}>Back</a>
<a href={`/app/projects/${projectId}/ship/finish`}>Agree and continue</a>
