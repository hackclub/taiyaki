<script lang="ts">
	import { tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { weeksUntilTaiyaki } from '#lib/event.ts';

	// Shown once on the dashboard, right after onboarding: a few lines of
	// dialogue in a box at the bottom of the screen. Everything else dims, and
	// the thing a line is about (a sidebar icon, the sign) stays lit through a
	// hole in the dim layer. The page marks those things with data-tour="…" and
	// gets the name back through `focus`, so it can light them up too.
	let {
		projectName,
		focus = $bindable(null),
		onfinish,
	}: {
		projectName: string | null;
		focus?: string | null;
		onfinish: () => void;
	} = $props();

	type Part = { t: string; strong?: boolean };
	type Line = { parts: Part[]; target?: string; button: string };

	const weeks = weeksUntilTaiyaki();

	const lines: Line[] = $derived([
		{
			parts: [
				{ t: 'ok awesome! now start working on ' },
				{ t: projectName || 'your project', strong: true },
				{ t: '. if you need help, ask in ' },
				{ t: '#taiyaki-help', strong: true },
				{ t: '!' },
			],
			target: 'projects',
			button: 'ok!',
		},
		{
			parts:
				weeks === null
					? [{ t: 'taiyaki is coming up soon!' }]
					: weeks === 1
						? [{ t: 'taiyaki is ' }, { t: 'next week', strong: true }, { t: '!!' }]
						: [{ t: 'taiyaki is in ' }, { t: `${weeks} weeks`, strong: true }, { t: '!' }],
			button: 'ok',
		},
		{
			parts: [{ t: 'lock in so we can see you in ' }, { t: 'osaka', strong: true }, { t: '!' }],
			button: 'locking in',
		},
		{
			parts: [
				{ t: 'every approved hour you spend coding earns you ' },
				{ t: 'beans', strong: true },
				{ t: '. spend them in the ' },
				{ t: 'shop', strong: true },
				{ t: ' on prizes!' },
			],
			target: 'shop',
			button: 'ooh',
		},
		{
			parts: [{ t: 'your beans show up here on your sign, next to the fish.' }],
			target: 'sign',
			button: "let's go!",
		},
	]);

	let index = $state(0);
	const line = $derived(lines[index]);
	const isLast = $derived(index === lines.length - 1);
	const plain = (parts: Part[]) => parts.map((p) => p.t).join('');

	const reducedMotion =
		typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	// Typed out a letter at a time, like game dialogue. The full line is laid
	// out underneath (invisible) so the box doesn't grow as it types, and
	// screen readers get the whole line at once from a live region.
	let shown = $state(reducedMotion ? Infinity : 0);
	$effect(() => {
		const i = index;
		if (reducedMotion) {
			shown = Infinity;
			return;
		}
		shown = 0;
		const id = setInterval(() => {
			shown += 1;
			if (shown >= plain(lines[i].parts).length) clearInterval(id);
		}, 22);
		return () => clearInterval(id);
	});

	// the parts cut off after `count` letters
	function upTo(parts: Part[], count: number): Part[] {
		const out: Part[] = [];
		let left = count;
		for (const p of parts) {
			if (left <= 0) break;
			out.push({ ...p, t: p.t.slice(0, left) });
			left -= p.t.length;
		}
		return out;
	}

	// The lit hole: the target's box, grown to take in anything drawn outside
	// it (a sidebar icon's label pops out to its right), plus some room.
	const PAD = 14;
	let hole = $state<{ x: number; y: number; w: number; h: number } | null>(null);

	function measure() {
		const el = line.target ? document.querySelector<HTMLElement>(`[data-tour="${line.target}"]`) : null;
		if (!el) {
			hole = null;
			return;
		}
		let { left, top, right, bottom } = el.getBoundingClientRect();
		for (const child of el.querySelectorAll('*')) {
			const r = child.getBoundingClientRect();
			if (!r.width || !r.height) continue;
			left = Math.min(left, r.left);
			top = Math.min(top, r.top);
			right = Math.max(right, r.right);
			bottom = Math.max(bottom, r.bottom);
		}
		hole = { x: left - PAD, y: top - PAD, w: right - left + PAD * 2, h: bottom - top + PAD * 2 };
	}

	let okButton = $state<HTMLButtonElement>();

	// On each line: tell the page what to light up, measure once it has (two
	// frames, so its class is applied and laid out), and put focus on "ok".
	$effect(() => {
		focus = line.target ?? null;
		let raf = requestAnimationFrame(() => {
			raf = requestAnimationFrame(measure);
		});
		const focusOk = () => okButton?.focus();
		tick().then(focusOk);
		// Right after onboarding its window is still animating closed, and
		// while that modal is open nothing else can take focus, so try again
		// once it's gone.
		const retry = setTimeout(focusOk, 300);
		return () => {
			cancelAnimationFrame(raf);
			clearTimeout(retry);
		};
	});

	// Out of the way of the lit thing: the box sits at the bottom unless the
	// hole reaches down into where it would be.
	let boxHeight = $state(0);
	let viewportHeight = $state(typeof innerHeight === 'number' ? innerHeight : 800);
	const atTop = $derived(!!hole && hole.y + hole.h > viewportHeight - boxHeight - 48);

	function next() {
		// a click while it's still typing just finishes the line
		if (shown < plain(line.parts).length) {
			shown = Infinity;
			return;
		}
		if (isLast) finish();
		else index += 1;
	}

	function finish() {
		focus = null;
		onfinish();
	}
</script>

<svelte:window
	bind:innerHeight={viewportHeight}
	onresize={measure}
	onkeydown={(e) => {
		if (e.key === 'Escape') finish();
	}}
/>

{#snippet say(parts: Part[])}
	{#each parts as p, i (i)}
		{#if p.strong}<strong>{p.t}</strong>{:else}{p.t}{/if}
	{/each}
{/snippet}

<div
	class="tour"
	class:still={reducedMotion}
	role="dialog"
	aria-modal="true"
	aria-label="Welcome to Taiyaki"
	transition:fade={{ duration: reducedMotion ? 0 : 220 }}
>
	<!-- the dim layer is this hole's huge shadow; with nothing to show it
	     shrinks to a point in the middle and the shadow covers everything -->
	<div
		class="hole"
		class:empty={!hole}
		style:left={hole ? `${hole.x}px` : '50%'}
		style:top={hole ? `${hole.y}px` : '50%'}
		style:width={hole ? `${hole.w}px` : '0px'}
		style:height={hole ? `${hole.h}px` : '0px'}
	></div>

	<div class="dock" class:atTop bind:offsetHeight={boxHeight}>
		{#key index}
			<div class="tk-card box" in:fly={{ y: reducedMotion ? 0 : 12, duration: reducedMotion ? 0 : 200 }}>
				<p class="line">
					<span class="full" aria-hidden="true">{@render say(line.parts)}</span>
					<span class="typed" aria-hidden="true">{@render say(upTo(line.parts, shown))}</span>
				</p>
				<p class="sr-only" aria-live="polite">{plain(line.parts)}</p>

				<div class="row">
					<span class="count">{index + 1} / {lines.length}</span>
					{#if !isLast}
						<button type="button" class="tk-plain skip" onclick={finish}>skip</button>
					{/if}
					<button type="button" class="ok" bind:this={okButton} onclick={next}>{line.button}</button>
				</div>
			</div>
		{/key}
	</div>
</div>

<style>
	/* catches every click, so the dimmed page can't be used mid-tour */
	.tour {
		position: fixed;
		inset: 0;
		z-index: 30;
		overflow: hidden;
	}

	.hole {
		position: absolute;
		border-radius: 26px;
		box-shadow: 0 0 0 200vmax rgb(0 32 58 / 0.62);
		outline: 4px dashed rgb(255 255 255 / 0.95);
		outline-offset: 4px;
		pointer-events: none;
		transition:
			left 420ms cubic-bezier(0.34, 1.2, 0.64, 1),
			top 420ms cubic-bezier(0.34, 1.2, 0.64, 1),
			width 420ms cubic-bezier(0.34, 1.2, 0.64, 1),
			height 420ms cubic-bezier(0.34, 1.2, 0.64, 1),
			outline-color 200ms ease;
	}

	.hole.empty {
		outline-color: transparent;
	}

	.still .hole {
		transition: none;
	}

	/* the dialogue box, bottom centre (or top centre when the lit thing is
	   down there) */
	.dock {
		position: absolute;
		left: 50%;
		bottom: clamp(16px, 5svh, 48px);
		width: min(700px, calc(100vw - 40px));
		transform: translateX(-50%);
	}

	.dock.atTop {
		bottom: auto;
		top: clamp(16px, 5svh, 48px);
	}

	.box {
		--box-shadow: -9px 6px 0 #0a6fb8;
		padding: 24px 28px 14px;
	}

	.line {
		display: grid;
		margin: 0 0 14px;
		font-size: clamp(20px, 2.2vw, 26px);
		line-height: 1.4;
		color: var(--ink);
	}

	/* the full line holds the space; the typed one sits over it */
	.line > span {
		grid-area: 1 / 1;
	}

	.line .full {
		visibility: hidden;
	}

	.line strong {
		color: #0a6fb8;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 4px 18px;
	}

	.count {
		margin-right: auto;
		color: var(--ink-soft);
		font-style: italic;
		font-size: 17px;
	}

	button.skip {
		color: var(--ink-soft);
		font-style: italic;
		font-size: 20px;
	}

	button.ok {
		--box-fill: #0a6fb8;
		--box-shadow: -6px 5px 0 #6dc0f5;
		color: #fff;
		margin: 0 0 6px 10px;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
