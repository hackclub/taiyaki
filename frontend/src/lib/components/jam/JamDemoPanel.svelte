<script lang="ts">
	import { SCENARIOS } from './jam-demo.ts';

	// Local testing only (?jamdemo): a panel on the right edge of the screen
	// for jumping the jam window to any moment of the jam (jam-demo.ts). The
	// window is a modal dialog, which makes the rest of the page unclickable,
	// so the panel moves itself into that dialog; position: fixed still pins
	// it to the screen's edge. The crew window's ?crewdemo uses it too, with
	// its own scenarios.
	let {
		current,
		onpick,
		scenarios = SCENARIOS,
		label = 'Sample jam states',
	}: {
		current: string;
		onpick: (id: string) => void;
		scenarios?: { id: string; group: string; label: string }[];
		label?: string;
	} = $props();

	let open = $state(true);

	const groups = $derived([...new Set(scenarios.map((s) => s.group))]);

	function intoDialog(node: HTMLElement) {
		node.closest('dialog')?.append(node);
	}
</script>

<aside class="demo-panel" class:closed={!open} use:intoDialog aria-label={label}>
	<button type="button" class="toggle tk-plain" aria-expanded={open} onclick={() => (open = !open)}>
		{open ? 'sample states ›' : '‹ samples'}
	</button>
	{#if open}
		{#each groups as group (group)}
			<p class="group">{group}</p>
			<ul>
				{#each scenarios.filter((s) => s.group === group) as s (s.id)}
					<li>
						<button
							type="button"
							class="pick tk-plain"
							class:active={s.id === current}
							aria-pressed={s.id === current}
							onclick={() => onpick(s.id)}>{s.label}</button
						>
					</li>
				{/each}
			</ul>
		{/each}
		<p class="note">only changes this page</p>
	{/if}
</aside>

<style>
	/* plain on purpose: a test tool, never shown on the real site */
	.demo-panel {
		position: fixed;
		top: 50%;
		right: 10px;
		z-index: 10;
		width: 210px;
		max-height: 92svh;
		overflow-y: auto;
		padding: 10px 12px;
		box-sizing: border-box;
		border: 2px dashed #c59960;
		border-radius: 10px;
		background: rgb(255 250 240 / 0.97);
		box-shadow: 0 4px 16px rgb(0 0 0 / 0.15);
		font-size: 15px;
		line-height: 1.25;
		color: var(--ink);
		transform: translateY(-50%);
	}

	.demo-panel.closed {
		width: auto;
	}

	.toggle {
		display: block;
		width: 100%;
		margin: 0;
		padding: 2px 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: bold;
		text-align: left;
		color: inherit;
		cursor: var(--cursor-hand);
	}

	.group {
		margin: 10px 0 4px;
		font-size: 13px;
		letter-spacing: 0.04em;
		color: #a07a45;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		margin: 0;
		padding: 0;
		border: 0;
	}

	.pick {
		display: block;
		width: 100%;
		margin: 0;
		padding: 5px 8px;
		border: 0;
		border-radius: 6px;
		background: none;
		font: inherit;
		text-align: left;
		color: inherit;
		cursor: var(--cursor-hand);
	}

	.pick:hover {
		background: #f3e4c8;
	}

	.pick.active {
		background: #e2b979;
		color: #fff;
	}

	.pick:focus-visible,
	.toggle:focus-visible {
		outline: 2px dashed var(--ink);
		outline-offset: 1px;
	}

	.note {
		margin: 10px 0 0;
		font-size: 12px;
		color: #a07a45;
	}
</style>
