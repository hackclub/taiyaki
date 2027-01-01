<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate, pushState, replaceState } from '$app/navigation';
	import { onMount } from 'svelte';
	import { api } from '#lib/api/index.ts';
	import { userStore } from '#lib/store/userCache.ts';
	import { projectsStore, fetchProjects } from '#lib/store/projectCache.ts';
	import { takeCrewInvite } from '#lib/store/crewCache.ts';
	import Window from '#lib/components/Window.svelte';
	import FAQ from '#lib/components/FAQ.svelte';
	import Guides from '#lib/components/Guides.svelte';
	import GuideView from '#lib/components/GuideView.svelte';
	import ProjectsList from '#lib/components/ProjectsList.svelte';
	import ProjectDetail from '#lib/components/ProjectDetail.svelte';
	import NewProjectForm from '#lib/components/NewProjectForm.svelte';
	import EditProject from '#lib/components/project/EditProject.svelte';
	import LinkHackatime from '#lib/components/project/LinkHackatime.svelte';
	import ShipPresubmit from '#lib/components/project/ShipPresubmit.svelte';
	import ShipProject from '#lib/components/project/ShipProject.svelte';
	import ShipPersonal from '#lib/components/project/ShipPersonal.svelte';
	import ShipFinish from '#lib/components/project/ShipFinish.svelte';
	import ShipSteps from '#lib/components/project/ShipSteps.svelte';
	import ShopList from '#lib/components/ShopList.svelte';
	import ShopItem from '#lib/components/ShopItem.svelte';
	import ExploreFeed from '#lib/components/ExploreFeed.svelte';
	import PublicProjectView from '#lib/components/PublicProjectView.svelte';
	import DisplayNameSetting from '#lib/components/DisplayNameSetting.svelte';
	import ReferPanel from '#lib/components/ReferPanel.svelte';
	import CommunityEvents from '#lib/components/CommunityEvents.svelte';
	import SongOfTheDay from '#lib/components/SongOfTheDay.svelte';
	import CrewTile from '#lib/components/crew/CrewTile.svelte';
	import CrewWindow from '#lib/components/crew/CrewWindow.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import JamWindow from '#lib/components/jam/JamWindow.svelte';
	import JamTag from '#lib/components/jam/JamTag.svelte';
	import JamTeamNotes from '#lib/components/jam/JamTeamNotes.svelte';
	import WelcomeTour from '#lib/components/WelcomeTour.svelte';
	import { SCENE_SIZES, grass, sign, sky } from '#lib/scene.ts';

	type WindowName = NonNullable<App.PageState['window']>;
	type ShipStep = NonNullable<App.PageState['step']>;

	const WINDOWS: WindowName[] = [
		'projects',
		'guides',
		'guide',
		'faq',
		'shop',
		'shop-item',
		'explore',
		'view-project',
		'refer',
		'new-project',
		'project',
		'edit',
		'hackatime',
		'ship',
		'profile',
		'community',
		'crew',
		'jam',
	];
	// windows that are about one project and need its id (view-project is
	// someone else's, read-only, opened from explore)
	const PROJECT_WINDOWS: WindowName[] = ['project', 'edit', 'hackatime', 'ship', 'view-project'];
	const SHIP_STEPS: ShipStep[] = ['presubmit', 'project', 'personal', 'finish'];

	// The sidebar is drawn twice ($lib/assets/hero/nav): outlined icons, and the
	// same icons filled in for hover. Both are just the sidebar, 234×751 (cut
	// from 1920×1080 canvases at x 100, y 159). Each icon's box is in px from
	// the sidebar's top left (8px of slack around the drawing), about 10px
	// bigger than the icon itself. Each link keeps a real href so a middle-click
	// or new tab still works.
	const BAR = { w: 234, h: 751 };
	const navLinks: { window: WindowName; label: string; box: [number, number, number, number] }[] = [
		{ window: 'projects', label: 'projs', box: [42, 59, 188, 163] },
		{ window: 'shop', label: 'shop', box: [37, 176, 185, 285] },
		{ window: 'explore', label: 'explore', box: [51, 299, 183, 424] },
		{ window: 'guides', label: 'guides', box: [50, 435, 188, 553] },
		{ window: 'faq', label: 'faq', box: [47, 558, 197, 694] },
	];

	const pct = (n: number) => `${+(n * 100).toFixed(3)}%`;

	// Shows just the part of the sidebar drawing inside a box (x, y, w, h in its
	// px): the drawing is scaled so that box fills the element.
	function crop(x: number, y: number, w: number, h: number) {
		return {
			size: `${pct(BAR.w / w)} ${pct(BAR.h / h)}`,
			position: `${pct(x / (BAR.w - w))} ${pct(y / (BAR.h - h))}`,
		};
	}

	function iconStyle([x0, y0, x1, y1]: [number, number, number, number]) {
		const w = x1 - x0;
		const h = y1 - y0;
		const fill = crop(x0, y0, w, h);
		return [
			`left: ${pct(x0 / BAR.w)}`,
			`top: ${pct(y0 / BAR.h)}`,
			`width: ${pct(w / BAR.w)}`,
			`height: ${pct(h / BAR.h)}`,
			`--fill-size: ${fill.size}`,
			`--fill-position: ${fill.position}`,
			// the label starts just past the sidebar's right edge
			`--label-left: calc(${pct((BAR.w - x0) / w)} + 14px)`,
		].join('; ');
	}

	const openWindow = $derived(page.state.window);

	const projectId = $derived(page.state.projectId ? String(page.state.projectId) : null);

	// Links can't set page state, so anything that wants a window (other pages,
	// links inside windows) goes to /app?window=…&project=…&step=… instead.
	// After that navigation lands, swap the address for real state so the back
	// button closes the window. Going back never re-reads the address, or a
	// window would reopen every time you went back past where it was opened.
	// The dashboard only mounts once sign-in is checked, which is after the
	// navigation that brought us here, so check on mount too. Once handled the
	// address is plain /app again, so running twice does nothing.
	onMount(openFromAddress);
	afterNavigate((nav) => {
		// SvelteKit 3 also runs this for our own shallow pushState/replaceState
		if (nav.shallow) return;
		if (nav.type !== 'popstate') openFromAddress();
	});

	// Onboarding ends by sending people to /app?post-onboarding: show the
	// welcome tour once, about the project they just made (their newest), and
	// drop the flag from the address so a reload doesn't replay it.
	let touring = $state(false);
	let tourProject = $state<string | null>(null);
	let tourFocus = $state<string | null>(null);

	function startTour() {
		replaceState('/app', {});
		touring = true;
		// forced: onboarding cached the list from before the project existed
		fetchProjects(true)
			.then((projects) => {
				const newest = [...(projects ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
				tourProject = newest?.projectTitle ?? null;
			})
			.catch(() => {});
	}

	function openFromAddress() {
		const params = page.url.searchParams;
		if (params.has('post-onboarding')) startTour();
		const name = params.get('window') as WindowName | null;
		if (!name || !WINDOWS.includes(name)) return openKeptInvite();
		const id = Number(params.get('project')) || undefined;
		if (PROJECT_WINDOWS.includes(name) && !id) return;
		const itemId = Number(params.get('item')) || undefined;
		if (name === 'shop-item' && !itemId) return;
		const guideId = Number(params.get('guide')) || undefined;
		if (name === 'guide' && !guideId) return;
		// the integrity agreement used to be its own step; it's on submit now
		const rawStep = params.get('step');
		const stepParam = (rawStep === 'integrity' ? 'finish' : rawStep) as ShipStep | null;
		const step = name === 'ship' ? (stepParam && SHIP_STEPS.includes(stepParam) ? stepParam : 'presubmit') : undefined;
		// a crew invite link: the crew to show before joining. The layout kept
		// its code in case of a redirect; it's here, so that copy isn't needed.
		const crewCode = name === 'crew' ? params.get('code')?.trim() || undefined : undefined;
		if (name === 'crew') takeCrewInvite();
		replaceState('/app', {});
		pushState('', { window: name, projectId: id, itemId, guideId, step, crewCode });
	}

	// A crew invite link opened before signing in or finishing onboarding
	// lost its address in the redirect; the layout kept the code, so the crew
	// window opens with it once the dashboard shows.
	function openKeptInvite() {
		const crewCode = takeCrewInvite();
		if (crewCode) pushState('', { window: 'crew', crewCode });
	}

	function open(e: MouseEvent, name: WindowName) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', { window: name });
	}

	function close() {
		if (page.state.window) history.back();
	}

	// The bean balance shown on the sign, next to the fish.
	let balance = $state<number | null>(null);
	onMount(() => {
		api
			.GET('/api/shop/auth/balance')
			.then(({ data }) => {
				if (data) balance = data.balance;
			})
			.catch(() => {});
	});

	// Projects with no Hackatime project linked count no time, so they can never
	// ship. A note at the top of the scene stays until each one's linked (linking
	// is skippable in onboarding). Permanently rejected projects can't be linked.
	// Re-read whenever a window opens or closes: linking clears the list cache,
	// so this refetches then and the note goes away (otherwise it's a cache hit).
	$effect(() => {
		void openWindow;
		fetchProjects().catch(() => {});
	});
	const unlinked = $derived(
		$projectsStore.projects.filter((p) => !p.permReject && (p.nowHackatimeProjects?.length ?? 0) === 0),
	);
	// one project goes straight to linking it; several go to the list, where
	// each unlinked tile has its own button
	const linkTarget = $derived(
		unlinked.length === 1
			? { href: `/app?window=hackatime&project=${unlinked[0].projectId}`, state: { window: 'hackatime' as const, projectId: unlinked[0].projectId } }
			: { href: '/app?window=projects', state: { window: 'projects' as const } },
	);

	function openLink(e: MouseEvent) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		pushState('', linkTarget.state);
	}

	async function logout() {
		await api.POST('/api/user/auth/logout');
		window.location.href = '/';
	}

	// Parallax: the mouse position, from -1 to 1 across the screen. Each layer
	// moves by its own depth, so nearer layers shift more.
	let px = $state(0);
	let py = $state(0);
	const reducedMotion =
		typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	function onPointerMove(e: PointerEvent) {
		// held still during the tour, so the lit things stay inside their hole
		if (reducedMotion || touring || e.pointerType === 'touch') return;
		px = (e.clientX / innerWidth) * 2 - 1;
		py = (e.clientY / innerHeight) * 2 - 1;
	}
</script>

<svelte:window onpointermove={onPointerMove} />

<!-- The scene art is already loaded by the time this shows: app/+layout.svelte
     fetches the same files (via $lib/scene.ts) behind the loading screen, along
     with the sidebar and window frame. -->
<!-- inert during the tour, so Tab can't wander off into the dimmed scene -->
<div class="stage" inert={touring}>
	<!-- The sky fills the whole screen on its own; cropping a gradient doesn't show. -->
	<enhanced:img class="sky" style:--px={px} style:--py={py} src={sky} sizes={SCENE_SIZES} alt="" />

	<div class="scene" style:--px={px} style:--py={py}>
		<!-- back to front; --depth is how far each layer shifts, in % of the scene.
		     The sign sits behind the grass, and the grass and cat move together. -->
		<div class="layer" style:--depth="0.5">
			<!-- the grass covers this, but the drawings let clicks through. It comes
			     first so hovering it can grow the sign art right after it. -->
			<button
				type="button"
				class="spot sign"
				class:lit={tourFocus === 'sign'}
				data-tour="sign"
				onclick={(e) => open(e, 'profile')}
			>
				<span class="sr-only">{$userStore.userName || 'your profile'}</span>
			</button>
			<div class="sign-art">
				<enhanced:img src={sign} sizes={SCENE_SIZES} alt="" />
				<!-- written on the sign: the name above the fish, the balance to its left -->
				<p class="sign-name" style:--name-len={Math.max($userStore.userName.length, 1)}>{$userStore.userName}</p>
				{#if balance !== null}
					<p class="sign-beans" aria-label="{balance} beans">{balance}</p>
				{/if}
			</div>
		</div>

		<div class="layer" style:--depth="0.9">
			<!-- the grass drawing includes the cat and blanket -->
			<enhanced:img src={grass} sizes={SCENE_SIZES} alt="" />
		</div>
	</div>

	<nav class="sidebar" aria-label="Main">
		{#each navLinks as link (link.label)}
			<a
				href="/app?window={link.window}"
				class="icon"
				class:lit={tourFocus === link.window}
				data-tour={link.window}
				style={iconStyle(link.box)}
				onclick={(e) => open(e, link.window)}
			>
				<span class="fill" aria-hidden="true"></span>
				<span class="label" data-text={link.label}>{link.label}</span>
			</a>
		{/each}
	</nav>

	<!-- The top-right corner: today's song (a mini CD player) with the crew
	     tile under it. A column, so the tile moves down when the song has a
	     long title or its player is open. -->
	<div class="corner">
		<SongOfTheDay />
		<CrewTile onopen={(e) => open(e, 'crew')} {openWindow} hold={touring} />
	</div>

	<!-- Taiyaki's Jam to Japan, in the bottom-right corner; opens the jam window -->
	<JamTag onclick={() => pushState('', { window: 'jam' })} />

	<!-- notes at the top of the scene, stacked: link Hackatime, then any
	     requests to join your jam team. Held back during the welcome tour, or
	     they'd show through its highlight. -->
	<div class="notes" style:display={touring ? 'none' : null}>
		{#if unlinked.length > 0}
			<div class="tk-card link-note" role="status">
				<p>
					<strong>Your time isn't being tracked yet!</strong>
					{unlinked.length === 1
						? `Link "${unlinked[0].projectTitle}" to Hackatime so your hours count.`
						: `${unlinked.length} of your projects aren't linked to Hackatime, so their hours don't count.`}
				</p>
				<a href={linkTarget.href} class="tk-button tk-button--grass" onclick={openLink}>link Hackatime</a>
			</div>
		{/if}
		<JamTeamNotes refreshKey={openWindow} />
	</div>
</div>

<!-- waits for any window (a crew invite, say) to close: a modal covers it -->
{#if touring && !openWindow}
	<WelcomeTour projectName={tourProject} bind:focus={tourFocus} onfinish={() => (touring = false)} />
{/if}

{#if openWindow === 'projects'}
	<Window label="Projects" onclose={close}><ProjectsList /></Window>
{:else if openWindow === 'new-project'}
	<Window label="New project" onclose={close}><NewProjectForm /></Window>
{:else if projectId && openWindow === 'project'}
	{#key projectId}
		<Window label="Project" onclose={close}><ProjectDetail {projectId} /></Window>
	{/key}
{:else if projectId && openWindow === 'edit'}
	{#key projectId}
		<Window label="Edit project" onclose={close}><EditProject {projectId} /></Window>
	{/key}
{:else if projectId && openWindow === 'hackatime'}
	{#key projectId}
		<Window label="Link Hackatime" onclose={close}><LinkHackatime {projectId} /></Window>
	{/key}
{:else if projectId && openWindow === 'ship'}
	{#key `${projectId}-${page.state.step}`}
		<Window label="Ship your project" onclose={close}>
			<div class="ship-flow">
				<ShipSteps step={page.state.step} />
				{#if page.state.step === 'project'}
					<ShipProject {projectId} />
				{:else if page.state.step === 'personal'}
					<ShipPersonal {projectId} />
				{:else if page.state.step === 'finish'}
					<ShipFinish {projectId} />
				{:else}
					<ShipPresubmit {projectId} />
				{/if}
			</div>
		</Window>
	{/key}
{:else if openWindow === 'guides'}
	<Window label="Guides" onclose={close}>
		<h1>Guides</h1>
		<Guides />
	</Window>
{:else if openWindow === 'guide' && page.state.guideId}
	{#key page.state.guideId}
		<Window label="Guide" onclose={close}><GuideView guideId={page.state.guideId} /></Window>
	{/key}
{:else if openWindow === 'faq'}
	<Window label="FAQ" onclose={close}>
		<h1>FAQ</h1>
		<FAQ />
	</Window>
{:else if openWindow === 'shop'}
	<Window label="Shop" onclose={close}><ShopList /></Window>
	{:else if openWindow === 'shop-item' && page.state.itemId}
		{#key page.state.itemId}
			<Window label="Shop item" noX onclose={close}><ShopItem itemId={page.state.itemId} /></Window>
		{/key}
	{:else if openWindow === 'explore'}
		<!-- full width, so comments can open in a pane beside the feed; no
		     scrollbar, since the fade at the edges already shows there's more -->
		<Window label="Explore" onclose={close} noScrollbar><ExploreFeed /></Window>
	{:else if projectId && openWindow === 'view-project'}
		{#key projectId}
			<Window label="Project" onclose={close}><PublicProjectView projectId={Number(projectId)} /></Window>
		{/key}
{:else if openWindow === 'refer'}
	<Window label="Refer a friend" narrow onclose={close}><ReferPanel /></Window>
{:else if openWindow === 'jam'}
	<Window label="Taiyaki's Jam to Japan" onclose={close}><JamWindow /></Window>
{:else if openWindow === 'community'}
	<Window label="Community events" narrow onclose={close}><CommunityEvents /></Window>
{:else if openWindow === 'crew'}
	<Window label="Crew" onclose={close}><CrewWindow code={page.state.crewCode ?? null} /></Window>
{:else if openWindow === 'profile'}
	<Window label="Profile" narrow onclose={close}>
		<!-- the picture comes after the name in the page but shows first, so the
		     name stays the window's first heading and keeps clear of the x -->
		<div class="profile-head">
			<h1 class="profile-name" class:long={$userStore.userName.length > 12}>{$userStore.userName}</h1>
			<Avatar src={$userStore.avatarUrl} size="clamp(64px, 9vw, 92px)" loading="eager" />
		</div>
		<ul class="tk-list profile-links">
			<li><a href="/app?window=refer">refer a friend</a></li>
			<li><a href="/app?window=community">community events</a></li>
		</ul>
		<DisplayNameSetting />
		<button type="button" class="tk-button--ghost" onclick={logout}>log out</button>
	</Window>
{/if}

<style>
	/* the scene is art, not text, so select-all skips it */
	.stage {
		position: fixed;
		inset: 0;
		overflow: hidden;
		user-select: none;
		background: #8ecdef;
	}

	/* The sky covers the whole screen, like a background photo. It's a soft
	   gradient, so whatever gets cropped off it doesn't show. */
	.sky {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		pointer-events: none;
		transform: translate(calc(var(--px) * -0.3%), calc(var(--py) * -0.2%)) scale(1.02);
		transition: transform 300ms ease-out;
	}

	/* The rest of the scene always spans the full width and sits on the bottom
	   edge, so there are never bars at the sides. On a screen 16:9 or taller the
	   whole scene shows with sky above it; on a wider one, a strip off the top of
	   the scene is lost instead. */
	.scene {
		position: absolute;
		bottom: 0;
		left: 0;
		width: 100%;
		aspect-ratio: 16 / 9;
		/* lets text on the scene size itself in cqw, so it scales with the art */
		container-type: inline-size;
	}

	/* Every layer is a full 16:9 copy of the scene, scaled up just enough (2%,
	   so 1% each side) that its edges never show while it shifts. Depths stay
	   at 1 or under to fit inside that. */
	.layer {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		transform: translate(calc(var(--px) * var(--depth) * -1%), calc(var(--py) * var(--depth) * -0.6%))
			scale(1.02);
		transition: transform 300ms ease-out;
	}

	/* stacked drawings inside a layer; clicks pass through to anything behind */
	/* layers and their drawings let clicks through to anything behind; only
	   the clickable spots catch them */
	.layer,
	.layer enhanced\:img {
		pointer-events: none;
	}

	.layer .spot {
		pointer-events: auto;
	}

	/* enhanced\:img is how <enhanced:img> is matched here; the build turns it
	   back into img */
	.layer enhanced\:img {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
	}

	/*
	  Text written on the sign, placed around the fish in sign.png (x 1591–1653,
	  y 551–584 of 1920×1080). The name ends where the fish ends and sits just
	  above it, no wider than the board to its left; the balance ends just left
	  of the fish, centred on it. Both use the sign's darkest brown (its frame
	  and fish).
	*/
	.sign-name,
	.sign-beans {
		position: absolute;
		margin: 0;
		color: #cc9655;
		line-height: 1;
		white-space: nowrap;
		text-align: right;
		pointer-events: none;
	}

	.sign-name {
		/* a little in from the photo frame (x 1675) */
		right: 14%;
		bottom: 49.4%;
		max-width: 13.6%;
		overflow: hidden;
		text-overflow: ellipsis;
		/* shrinks longer names to fit the sign (about 0.55em a letter), down to
		   a size that's still readable; past that the ellipsis takes over */
		font-size: clamp(1.8cqw, calc(13.6cqw / (var(--name-len, 6) * 0.55)), 3.6cqw);
	}

	.sign-beans {
		right: 17.9%;
		top: 53%;
		transform: translateY(-50%);
		font-size: 1.5cqw;
	}

	.spot {
		position: absolute;
		display: block;
		padding: 0;
		border: 0;
		border-radius: 24px;
		background: none;
		box-shadow: none;
		cursor: var(--cursor-hand);
	}

	.spot:focus-visible {
		outline: 4px dashed var(--ink);
		outline-offset: 2px;
	}

	/* where the sign (board and legs) is in sign.png: x 1354–1831, y 420–800
	   of 1920×1080, in percent. Above the sign art so it still gets the click
	   while the art grows. */
	.sign {
		left: 70.5%;
		top: 38.9%;
		width: 24.8%;
		height: 35.2%;
		z-index: 1;
	}

	/* The sign drawing and everything written on it, grown a little from the
	   sign's centre on hover or keyboard focus. */
	.sign-art {
		position: absolute;
		inset: 0;
		transform-origin: 82.9% 56.5%;
		transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.sign:hover + .sign-art,
	.sign:focus-visible + .sign-art,
	.sign.lit + .sign-art {
		transform: scale(1.05);
	}

	/* The drawn sidebar, on the screen's left (not the scene, so cropping never
	   hides it and it doesn't drift with the parallax). Only the sidebar's part
	   of the outline drawing is shown. */
	.sidebar {
		/* the size it used to be, vertically centred: on a tall phone screen
		   the height alone would make it half the screen wide, so it's capped
		   by the width too */
		--base: min(78svh, 720px, 75vw);
		/* its bottom left corner sits a little below where that centred
		   sidebar's was (but never right on the screen's edge) */
		--bottom: max(12px, (100svh - var(--base)) / 2 - 4svh);
		position: absolute;
		left: clamp(24px, 3.5vw, 72px);
		bottom: var(--bottom);
		/* and it grows up and to the right from there, about a tenth bigger,
		   but never past the top of the screen */
		height: min(var(--base) * 1.12, 100svh - var(--bottom) - 16px);
		aspect-ratio: 234 / 751;
		background: url(../../../lib/assets/hero/nav/outline.webp) 0 0 / 100% 100% no-repeat;
	}

	/* Each icon is a link over its drawing. The filled version sits on top,
	   hidden, and shows (a little bigger) on hover or keyboard focus. */
	.icon {
		position: absolute;
		display: block;
		text-decoration: none;
		cursor: var(--cursor-hand);
	}

	.fill {
		position: absolute;
		inset: 0;
		background: url(../../../lib/assets/hero/nav/filled.webp) var(--fill-position) / var(--fill-size) no-repeat;
		opacity: 0;
		transition:
			opacity 120ms ease,
			transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	/* .lit: what the welcome tour is pointing at, shown as if hovered */
	.icon:hover .fill,
	.icon:focus-visible .fill,
	.icon.lit .fill {
		opacity: 1;
		transform: scale(1.12);
	}

	.icon:focus-visible {
		outline: none;
	}

	/* The name pops out to the right of the sidebar, white with a beige outline
	   to match the sidebar (a solid copy behind it, in the outline font whose e
	   and p have no holes). */
	.label {
		--size: clamp(40px, 4.8vw, 84px);
		position: absolute;
		left: var(--label-left);
		top: 50%;
		isolation: isolate;
		font: var(--size) / 1.1 var(--font-taiyaki), var(--font-judson), Georgia, serif;
		color: #fff;
		white-space: nowrap;
		pointer-events: none;
		opacity: 0;
		transform: translate(-10px, -50%);
		transition:
			opacity 140ms ease,
			transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
	}

	.label::before {
		content: attr(data-text);
		position: absolute;
		inset: 0;
		z-index: -1;
		font-family: var(--font-taiyaki-outline), var(--font-taiyaki), var(--font-judson), Georgia, serif;
		/* the sidebar's beige wood */
		color: #e1b778;
		-webkit-text-stroke: 10px #e1b778;
	}

	.icon:hover .label,
	.icon:focus-visible .label,
	.icon.lit .label {
		opacity: 1;
		transform: translate(0, -50%);
	}

	/* The top-right column (song CD, crew tile). It has no z-index of its own,
	   so the crew tile can still rise above the spotlight's dimming, and it
	   lets clicks through the gaps between its pieces. */
	.corner {
		position: absolute;
		top: clamp(12px, 2.2vw, 32px);
		right: clamp(12px, 2.2vw, 32px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: clamp(16px, 2.2vw, 28px);
		pointer-events: none;
	}

	.corner > :global(*) {
		pointer-events: auto;
	}

	/* The notes ("link Hackatime", jam team requests), stacked top centre over
	   the sky, clear of the CD in the top-right corner and under any window. */
	.notes {
		position: absolute;
		top: clamp(12px, 2.2vw, 32px);
		left: 50%;
		z-index: 2;
		display: grid;
		gap: 12px;
		width: min(640px, calc(100vw - 2 * clamp(150px, 16vw, 240px)));
		transform: translateX(-50%);
	}

	.link-note {
		margin: 0;
		padding: 16px 20px 12px;
		display: flex;
		align-items: center;
		gap: 8px 18px;
		user-select: text;
	}

	.link-note p {
		margin: 0;
		font-size: 19px;
		line-height: 1.25;
	}

	/* the font has one weight, so the headline stands out by size and colour */
	.link-note strong {
		display: block;
		font-size: 1.2em;
		color: var(--text-accent);
	}

	.link-note a {
		flex: none;
		margin: 0;
	}

	/* on a phone there's no room beside the CD to centre it, so it sits in the
	   top-left corner and the button drops under the text */
	@media (max-width: 760px) {
		.notes {
			left: 12px;
			width: calc(100vw - 12px - clamp(126px, 30vw, 150px));
			transform: none;
		}

		.link-note {
			flex-direction: column;
			align-items: flex-start;
		}

		.link-note p {
			font-size: 17px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sky,
		.layer,
		.sign-art,
		.fill,
		.label {
			transition: none;
		}
	}

	/* Each ship step is meant to fit the window without scrolling, so the
	   heading is smaller and sits closer to the step bar than in other windows.
	   (.tk-window .body is the window's own, so this outranks its h1 rule.) */
	:global(.tk-window .body .ship-flow h1) {
		font-size: clamp(36px, 4vw, 54px);
		margin-top: 12px;
		margin-bottom: 0.3em;
	}

	/* and the fields are a size down from the theme's */
	:global(.tk-window .body .ship-flow input:not([type='checkbox']):not([type='radio']):not([type='file'])),
	:global(.tk-window .body .ship-flow select),
	:global(.tk-window .body .ship-flow textarea) {
		padding: 10px 16px 6px;
		font-size: 20px;
		margin-bottom: 10px;
	}

	/* display names go up to 24 characters: wrap anywhere rather than spill
	   out of the window, and step down a size for the longer ones */
	:global(.tk-window h1.profile-name) {
		overflow-wrap: anywhere;
	}

	:global(.tk-window h1.profile-name.long) {
		font-size: clamp(32px, 4.5vw, 52px);
	}

	/* your picture to the left of your name, the pair where the heading
	   would be */
	.profile-head {
		display: flex;
		align-items: center;
		gap: clamp(14px, 2vw, 22px);
		margin: clamp(16px, 2.5vw, 28px) 0 24px;
	}

	.profile-head > :global(img) {
		order: -1;
	}

	.profile-head h1 {
		min-width: 0;
		margin-top: 0;
		margin-bottom: 0;
	}

	/* the profile's links don't need the dashed rules between rows */
	:global(.profile-links > li) {
		border-bottom: 0;
		/* tighter than the usual list rows */
		padding: 2px 0;
	}

	:global(.profile-links a) {
		text-decoration: none;
	}

	/* room between the links and the log out button */
	:global(.profile-links) {
		margin-bottom: 28px !important;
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
