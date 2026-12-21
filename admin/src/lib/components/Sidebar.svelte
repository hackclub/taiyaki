<script lang="ts">
	import { page } from '$app/state';
	import { asset, resolve } from '$app/paths';
	import { theme, toggleTheme } from '#lib/themeStore.ts';
	import { api } from '#lib/api/index.ts';
	import { clearUser } from '#lib/auth.ts';
	import { FAQ_EDITOR_PAGES, canTier2, hasRole, isFaqEditorOnly } from '#lib/roles.ts';
	import {
		Home,
		PlaySquare,
		BadgeCheck,
		FolderKanban,
		NotebookPen,
		Users,
		UsersRound,
		ShoppingBag,
		Gift,
		CalendarDays,
		Megaphone,
		CircleHelp,
		BookOpen,
		Receipt,
		Settings,
		ShieldCheck,
		HandCoins,
		Headphones,
		Trophy,
		Send,
		ShieldAlert,
		Upload,
		PanelLeftClose,
		PanelLeftOpen,
		Moon,
		Sun,
		LogOut,
		ChevronRight
	} from 'lucide-svelte';

	type NavItem = {
		href: string;
		url: string;
		label: string;
		icon: typeof Home;
		tint?: 'accent' | 'settings' | 'lilac';
	};

	type NavGroup = {
		id: string;
		// Groups without a label render flat, with no dropdown header.
		label?: string;
		items: NavItem[];
	};

	type Props = {
		user?: { email?: string; name?: string; roles?: string[] } | null;
		collapsed?: boolean;
		class?: string;
	};

	let { user = null, collapsed = $bindable(false), class: className = '' }: Props = $props();

	// Restrict the menu only when event_viewer is the user's *sole* elevated
	// role — an event_viewer who is also an admin/reviewer sees the full menu.
	const isEventViewerOnly = $derived(
		!!user?.roles?.includes('event_viewer') && !hasRole(user?.roles, 'admin', 'reviewer'),
	);
	// FAQ collaborators get only the FAQ and guides pages.
	const isFaqOnly = $derived(isFaqEditorOnly(user?.roles));
	const isSuperadmin = $derived(!!user?.roles?.includes('superadmin'));
	const isAdmin = $derived(hasRole(user?.roles, 'admin'));
	const isTier2 = $derived(canTier2(user?.roles));

	const allGroups: NavGroup[] = [
		{
			id: 'home',
			items: [{ href: '/home', url: resolve('home'), label: 'Home', icon: Home }]
		},
		{
			id: 'review',
			label: 'Review',
			items: [
				{ href: '/review', url: resolve('review'), label: 'Review', icon: PlaySquare, tint: 'accent' },
				{ href: '/review/tier2', url: resolve('review/tier2'), label: 'Tier 2', icon: BadgeCheck },
				{ href: '/fraud-review', url: resolve('fraud-review'), label: 'Fraud Gallery', icon: ShieldAlert, tint: 'lilac' },
				{ href: '/reviewer-payouts', url: resolve('reviewer-payouts'), label: 'Reviewer Payouts', icon: HandCoins }
			]
		},
		{
			id: 'people',
			label: 'People & Projects',
			items: [
				{ href: '/projects', url: resolve('projects'), label: 'Projects', icon: FolderKanban },
				{ href: '/devlogs', url: resolve('devlogs'), label: 'Devlogs', icon: NotebookPen },
				{ href: '/users', url: resolve('users'), label: 'Users', icon: Users },
				{ href: '/huddles', url: resolve('huddles'), label: 'Huddles', icon: Headphones },
				{ href: '/crews', url: resolve('crews'), label: 'Crews', icon: UsersRound },
				{ href: '/jam', url: resolve('jam'), label: 'Jam Leaderboard', icon: Trophy }
			]
		},
		{
			id: 'shop',
			label: 'Shop',
			items: [
				{ href: '/shop', url: resolve('shop'), label: 'Shop', icon: ShoppingBag },
				{ href: '/giftcodes', url: resolve('giftcodes'), label: 'Gift Codes', icon: Gift },
				{ href: '/transactions', url: resolve('transactions'), label: 'Transactions', icon: Receipt }
			]
		},
		{
			id: 'content',
			label: 'Content',
			items: [
				{ href: '/community-events', url: resolve('community-events'), label: 'Community Events', icon: CalendarDays },
				{ href: '/announcements', url: resolve('announcements'), label: 'Announcements', icon: Megaphone },
				{ href: '/faq', url: resolve('faq'), label: 'FAQ', icon: CircleHelp },
				{ href: '/guides', url: resolve('guides'), label: 'Guides', icon: BookOpen },
				{ href: '/shoku', url: resolve('shoku'), label: 'Post as shoku!', icon: Send }
			]
		}
	];

	// Pages whose endpoints are admin-only; reviewers would only get a 403.
	const adminOnlyHrefs = ['/huddles', '/devlogs', '/shoku', '/jam', '/crews'];

	// event_viewer is scoped to homepage stats and player-facing copy
	// (announcements, FAQ, guides); hide everything else.
	const EVENT_VIEWER_PAGES = ['/home', '/announcements', '/faq', '/guides'];

	const adminGroup = $derived<NavGroup>({
		id: 'admin',
		label: 'Admin',
		items: [
			{ href: '/settings', url: resolve('settings'), label: 'Org Settings', icon: Settings, tint: 'settings' },
			...(isSuperadmin
				? [
						{ href: '/manage-admins', url: resolve('manage-admins'), label: 'Manage Admins', icon: ShieldCheck, tint: 'settings' as const },
						{ href: '/import', url: resolve('import'), label: 'Import/Export CSV', icon: Upload, tint: 'settings' as const }
					]
				: [])
		]
	});

	const navGroups = $derived<NavGroup[]>(
		allGroups
			.map((g) => ({
				...g,
				items: g.items.filter((i) =>
					isFaqOnly
						? FAQ_EDITOR_PAGES.includes(i.href)
						: isEventViewerOnly
							? EVENT_VIEWER_PAGES.includes(i.href)
							: (!adminOnlyHrefs.includes(i.href) || isAdmin) &&
								(i.href !== '/review/tier2' || isTier2),
				),
			}))
			.filter((g) => g.items.length > 0),
	);

	// Which dropdowns are open. Persisted per browser; the group holding the
	// current page is always shown open so you never lose where you are.
	const OPEN_KEY = 'admin-sidebar-open-groups';
	function loadOpen(): Record<string, boolean> {
		try {
			return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}');
		} catch {
			return {};
		}
	}
	let openGroups = $state<Record<string, boolean>>(loadOpen());

	function groupHasActive(group: NavGroup): boolean {
		return group.items.some((i) => isActive(i.href));
	}

	function isOpen(group: NavGroup): boolean {
		return openGroups[group.id] ?? groupHasActive(group);
	}

	function toggleGroup(group: NavGroup) {
		openGroups[group.id] = !isOpen(group);
		try {
			localStorage.setItem(OPEN_KEY, JSON.stringify(openGroups));
		} catch {
			// Storage unavailable — the toggle still works for this session.
		}
	}

	function matches(href: string): boolean {
		const path = page.url.pathname.replace(/^\/admin/, '');
		if (href === '/') return path === '' || path === '/';
		return path === href || path.startsWith(href + '/');
	}

	// Only the most specific matching item is active, so /review/tier2
	// highlights Tier 2 and not Review as well.
	const activeHref = $derived(
		[...navGroups, adminGroup]
			.flatMap((g) => g.items.map((i) => i.href))
			.filter(matches)
			.sort((a, b) => b.length - a.length)[0] ?? null,
	);

	function isActive(href: string): boolean {
		return href === activeHref;
	}

	function displayName(): string {
		if (user?.name) return user.name;
		if (user?.email) return user.email.split('@')[0];
		return 'User';
	}

	async function signOut() {
		try {
			await api.POST('/api/user/auth/logout', {});
		} catch {
			// Session may already be dead server-side — proceed to login anyway.
		}
		clearUser();
		window.location.href = resolve('login');
	}

	function navItemClass(active: boolean, tint?: string): string {
		const base = 'border border-transparent';
		if (active) return base + ' border-ds-border! bg-ds-surface font-medium text-ds-text shadow-(--color-ds-shadow)';
		if (tint === 'accent') return base + ' border-ds-accent-bg! text-ds-accent hover:bg-ds-surface2';
		// Purple lilac, matching the Fraud Gallery page accent.
		if (tint === 'lilac') return base + ' border-[rgba(183,148,246,0.4)]! text-[#b794f6] hover:bg-ds-surface2';
		if (tint === 'settings') return base + ' border-ds-settings-bg! text-ds-settings hover:bg-ds-surface2';
		return base + ' text-ds-text-secondary hover:bg-ds-surface2';
	}
</script>

{#snippet navLink(item: NavItem)}
	<a
		href={item.url}
		class="flex shrink-0 items-center rounded-lg transition-[border-color,box-shadow,background-color] duration-200
			{collapsed ? 'justify-center p-2' : 'gap-1.5 px-2 py-1.5 text-xs'}
			{navItemClass(isActive(item.href), item.tint)}"
		title={collapsed ? item.label : undefined}
	>
		<item.icon size={16} class="shrink-0" />
		{#if !collapsed}
			<span class="truncate">{item.label}</span>
		{/if}
	</a>
{/snippet}

{#snippet group(g: NavGroup)}
	{#if collapsed || !g.label}
		<!-- Icon rail (or an unlabeled group): show every item flat. -->
		<div class="flex flex-col gap-1 {collapsed ? 'items-center' : ''}">
			{#each g.items as item (item.href)}
				{@render navLink(item)}
			{/each}
		</div>
	{:else}
		{@const open = isOpen(g)}
		<div class="flex flex-col gap-1">
			<button
				class="flex items-center gap-1 rounded px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ds-text-placeholder hover:text-ds-text"
				onclick={() => toggleGroup(g)}
				aria-expanded={open}
			>
				<ChevronRight size={12} class="shrink-0 transition-transform duration-150 {open ? 'rotate-90' : ''}" />
				<span class="truncate">{g.label}</span>
				{#if !open && groupHasActive(g)}
					<span class="ml-auto size-1.5 rounded-full bg-ds-accent"></span>
				{/if}
			</button>
			{#if open}
				{#each g.items as item (item.href)}
					{@render navLink(item)}
				{/each}
			{/if}
		</div>
	{/if}
{/snippet}

<aside
	class="sticky top-0 flex h-dvh shrink-0 flex-col gap-2 overflow-clip border-r border-ds-border bg-ds-bg font-dm
		{collapsed ? 'w-[52px]' : 'w-[200px]'} {className}"
	style="transition: width 0.2s ease"
>
	<!-- Logo + collapse toggle -->
	<div class="flex shrink-0 items-center px-3 pt-4 {collapsed ? 'justify-center' : 'justify-between'}">
		<img src={asset('logos/taiyaki.png')} alt="Taiyaki" class="size-6" />
		{#if !collapsed}
			<button
				class="rounded p-0.5 text-ds-text-placeholder hover:text-ds-text"
				onclick={() => (collapsed = true)}
				title="Collapse sidebar"
			>
				<PanelLeftClose size={16} />
			</button>
		{/if}
	</div>

	{#if collapsed}
		<div class="flex shrink-0 justify-center px-1">
			<button
				class="rounded p-1.5 text-ds-text-placeholder hover:text-ds-text"
				onclick={() => (collapsed = false)}
				title="Expand sidebar"
			>
				<PanelLeftOpen size={16} />
			</button>
		</div>
	{/if}

	<!-- Main navigation: scrolls on its own if the window is too short, so
	     the bottom controls and user row always stay on screen. -->
	<nav class="sidebar-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pb-1">
		{#each navGroups as g, i (g.id)}
			{#if collapsed && i > 0}
				<div class="mx-auto h-px w-6 shrink-0 bg-ds-border"></div>
			{/if}
			{@render group(g)}
		{/each}
	</nav>

	<!-- Bottom: theme toggle + admin group -->
	<div class="flex shrink-0 flex-col gap-1 px-2 {collapsed ? 'items-center' : ''}">
		{#if !isEventViewerOnly && !isFaqOnly}
			{#if collapsed}<div class="mx-auto mb-1 h-px w-6 bg-ds-border"></div>{/if}
			{@render group(adminGroup)}
		{/if}

		<button
			class="flex items-center rounded-lg text-ds-text-placeholder hover:bg-ds-surface2 hover:text-ds-text
				{collapsed ? 'justify-center p-2' : 'gap-1.5 px-2 py-1.5 text-xs'}"
			onclick={toggleTheme}
			title={$theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
		>
			{#if $theme === 'dark'}
				<Sun size={16} />
				{#if !collapsed}<span>Light Mode</span>{/if}
			{:else}
				<Moon size={16} />
				{#if !collapsed}<span>Dark Mode</span>{/if}
			{/if}
		</button>
	</div>

	<!-- User info + sign out -->
	<div class="flex shrink-0 items-center border-t border-ds-border p-3 {collapsed ? 'justify-center' : 'justify-between'}">
		<div class="flex min-w-0 items-center gap-1.5">
			<div class="flex size-5 shrink-0 items-center justify-center rounded-full bg-ds-border text-[10px] font-semibold text-ds-surface">
				{displayName().charAt(0).toUpperCase()}
			</div>
			{#if !collapsed}
				<span class="truncate text-xs font-semibold text-ds-text-muted">{displayName()}</span>
			{/if}
		</div>
		{#if !collapsed}
			<button
				class="rounded p-1 text-ds-text-placeholder hover:text-ds-text"
				onclick={signOut}
				title="Sign out"
			>
				<LogOut size={14} />
			</button>
		{/if}
	</div>
</aside>

<style>
	.sidebar-scroll {
		scrollbar-width: thin;
		scrollbar-color: var(--color-ds-border) transparent;
	}
</style>
