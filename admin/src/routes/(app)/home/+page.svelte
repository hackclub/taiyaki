<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { onMount, onDestroy, tick } from 'svelte';
	import { api, type components } from '#lib/api/index.ts';
	import { ensureUser } from '#lib/auth.ts';
	import { hasRole } from '#lib/roles.ts';
	import { Button } from '#lib/components/index.ts';
	import { theme } from '#lib/themeStore.ts';
	import type * as EChartsModule from 'echarts';
	import StatCard from '../review/stats/StatCard.svelte';

	// echarts is a ~1MB chunk; loading it dynamically after mount lets the page
	// shell paint immediately instead of blocking navigation on the chart bundle.
	let echarts: typeof EChartsModule;
	let echartsReady: Promise<unknown> | undefined;

	// ECharts tooltip `formatter` return values are injected as raw HTML. Any
	// user-controlled string (e.g. utm_source, taken verbatim from a query param
	// at signup) must be escaped before interpolation or it becomes stored XSS.
	function escapeHtml(value: string): string {
		return String(value)
			.replaceAll('&', '&amp;')
			.replaceAll('<', '&lt;')
			.replaceAll('>', '&gt;')
			.replaceAll('"', '&quot;')
			.replaceAll("'", '&#39;');
	}

	type Stats = components['schemas']['AdminStatsResponse'];
	type ReviewStats = components['schemas']['ReviewStatsResponse'];
	type DataPoint = { date: string; value: number };
	type EChart = EChartsModule.ECharts;

	let stats = $state<Stats | null>(null);
	let reviewStats = $state<ReviewStats | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let userRoles = $state<string[]>([]);
	let hoursDistMode = $state<'unshipped' | 'shipped' | 'approved'>('approved');
	let userHoursDistMode = $state<
		'tracked' | 'submitted' | 'submittedExcludingRejected' | 'approved'
	>('approved');

	// Chart instances for cleanup
	let charts: EChart[] = [];

	// Container refs
	let funnelEl = $state<HTMLDivElement | null>(null);
	let userGrowthEl = $state<HTMLDivElement | null>(null);
	let dauEl = $state<HTMLDivElement | null>(null);
	let dailyHoursEl = $state<HTMLDivElement | null>(null);
	let dailySubmissionsEl = $state<HTMLDivElement | null>(null);
	let signupsEl = $state<HTMLDivElement | null>(null);
	let utmEl = $state<HTMLDivElement | null>(null);
	let hoursDistributionEl = $state<HTMLDivElement | null>(null);
	let userHoursDistributionEl = $state<HTMLDivElement | null>(null);

	let homeTab = $state<'users' | 'dau' | 'signups' | 'projects' | 'hours'>('users');

	onMount(async () => {
		echartsReady = import('echarts').then((mod) => (echarts = mod));
		const me = await ensureUser();
		userRoles = me?.roles ?? [];
		loadStats();
		window.addEventListener('resize', handleResize);
	});

	$effect(() => {
		// Re-render charts when the tab changes so newly-mounted DOM nodes get bound.
		homeTab;
		if (stats) tick().then(() => renderAll());
	});

	onDestroy(() => {
		charts.forEach((c) => c.dispose());
		charts = [];
		if (typeof window !== 'undefined') window.removeEventListener('resize', handleResize);
	});

	function handleResize() {
		charts.forEach((c) => c.resize());
	}

	function formatHours(value: number) {
		return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
	}

	function formatCount(value: number) {
		return value.toLocaleString();
	}

	function formatPercent(value: number) {
		const sign = value >= 0 ? '+' : '';
		return `${sign}${value.toFixed(1)}%`;
	}

	function isDark() {
		return $theme === 'dark';
	}

	function textColor() { return isDark() ? '#e2e8f0' : '#334155'; }
	function dimColor() { return isDark() ? '#94a3b8' : '#64748b'; }
	function gridColor() { return isDark() ? '#334155' : '#e2e8f0'; }
	function bgColor() { return 'transparent'; }

	async function loadStats(force = false) {
		loading = true;
		error = null;
		try {
			const [statsRes, reviewRes] = await Promise.all([
				// Stats are served from a short-lived backend cache; force=true
				// (the Refresh button) recomputes them server-side.
				api.GET('/api/admin/stats', {
					params: { query: force ? { refresh: true } : {} },
				}),
				api.GET('/api/reviewer/stats'),
			]);
			if (statsRes.error) throw new Error('Failed to fetch stats');
			stats = statsRes.data ?? null;
			reviewStats = reviewRes.data ?? null;
			loading = false;
			await Promise.all([tick(), echartsReady]);
			renderAll();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to load stats';
		} finally {
			loading = false;
		}
	}

	function formatTotal(value: number): string {
		return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
	}

	function renderHoursDistribution() {
		const chart = initChart(hoursDistributionEl);
		if (!chart || !reviewStats) return;

		const data = reviewStats.hoursDistribution[hoursDistMode];
		const axisName =
			hoursDistMode === 'approved' ? 'approved hours' : 'tracked hours';
		const barColor =
			hoursDistMode === 'approved'
				? '#16a34a'
				: hoursDistMode === 'shipped'
					? '#f97316'
					: '#3b82f6';

		chart.setOption({
			backgroundColor: bgColor(),
			grid: { left: 45, right: 12, top: 16, bottom: 32 },
			xAxis: {
				type: 'category',
				data: data.map((d) => d.bucket),
				axisLabel: { color: dimColor(), fontSize: 10 },
				axisLine: { lineStyle: { color: gridColor() } },
				axisTick: { show: false },
				name: axisName,
				nameLocation: 'middle',
				nameGap: 26,
				nameTextStyle: { color: dimColor(), fontSize: 10 },
			},
			yAxis: {
				type: 'value',
				axisLabel: { color: dimColor(), fontSize: 10 },
				splitLine: { lineStyle: { color: gridColor(), type: 'dashed' } },
				axisLine: { show: false },
				min: 0,
			},
			tooltip: {
				trigger: 'axis',
				formatter: (params: any) => {
					const p = params[0];
					return `${p.axisValue}h<br/><b>${p.value}</b> projects`;
				},
			},
			series: [
				{
					type: 'bar',
					data: data.map((d) => d.count),
					itemStyle: { color: barColor },
					barWidth: '70%',
				},
			],
		});
	}

	function renderUserHoursDistribution() {
		const chart = initChart(userHoursDistributionEl);
		if (!chart || !reviewStats) return;

		// Drop the 0 bucket — it's dominated by users with no activity in that
		// mode and would otherwise flatten the rest of the distribution.
		const data = reviewStats.userHoursDistribution[userHoursDistMode].filter(
			(d) => d.bucket !== '0',
		);
		const axisLabel =
			userHoursDistMode === 'submittedExcludingRejected'
				? 'submitted (excl. rejected)'
				: userHoursDistMode;
		const axisName = `${axisLabel} hours`;
		const barColor =
			userHoursDistMode === 'approved'
				? '#16a34a'
				: userHoursDistMode === 'submitted' ||
				  userHoursDistMode === 'submittedExcludingRejected'
					? '#f97316'
					: '#3b82f6';

		chart.setOption({
			backgroundColor: bgColor(),
			grid: { left: 45, right: 12, top: 16, bottom: 32 },
			xAxis: {
				type: 'category',
				data: data.map((d) => d.bucket),
				axisLabel: { color: dimColor(), fontSize: 10 },
				axisLine: { lineStyle: { color: gridColor() } },
				axisTick: { show: false },
				name: axisName,
				nameLocation: 'middle',
				nameGap: 26,
				nameTextStyle: { color: dimColor(), fontSize: 10 },
			},
			yAxis: {
				type: 'value',
				axisLabel: { color: dimColor(), fontSize: 10 },
				splitLine: { lineStyle: { color: gridColor(), type: 'dashed' } },
				axisLine: { show: false },
				min: 0,
			},
			tooltip: {
				trigger: 'axis',
				formatter: (params: any) => {
					const p = params[0];
					return `${p.axisValue}h<br/><b>${p.value}</b> users`;
				},
			},
			series: [
				{
					type: 'bar',
					data: data.map((d) => d.count),
					itemStyle: { color: barColor },
					barWidth: '70%',
				},
			],
		});
	}

	function initChart(el: HTMLDivElement | null): EChart | null {
		if (!el || !echarts) return null;
		const existing = echarts.getInstanceByDom(el);
		if (existing) existing.dispose();
		const chart = echarts.init(el, undefined, { renderer: 'canvas' });
		charts.push(chart);
		return chart;
	}

	function renderAll() {
		if (!stats || !echarts) return;
		// Dispose old charts
		charts.forEach((c) => c.dispose());
		charts = [];

		renderFunnel();
		renderLineChart(userGrowthEl, stats.historical.newSignups, '#3b82f6', 'rgba(59,130,246,0.15)');
		renderLineChart(dauEl, stats.historical.dau, '#3b82f6', 'rgba(59,130,246,0.15)');
		renderLineChart(dailyHoursEl, stats.historical.dailyHoursLogged, '#22c55e', 'rgba(34,197,94,0.15)', 'h');
		renderLineChart(dailySubmissionsEl, stats.historical.dailySubmissionsLogged, '#f59e0b', 'rgba(245,158,11,0.15)');
		renderLineChart(signupsEl, stats.historical.newSignups, '#22c55e', 'rgba(34,197,94,0.15)');
		renderUtmChart();
		renderHoursDistribution();
		renderUserHoursDistribution();
	}

	function renderFunnel() {
		if (!funnelEl || !stats) return;
		funnelEl.innerHTML = '';

		const funnel = stats.funnel;
		const total = funnel.totalUsers || 1;

		const stages = [
			{ value: funnel.totalUsers, name: 'Total Users' },
			{ value: funnel.hasHackatime, name: 'Has Hackatime\nAccount' },
			{ value: funnel.createdProject, name: 'Created\nProject' },
			{ value: funnel.linkedHackatimeProject, name: 'Linked Hackatime\nProject' },
			{ value: funnel.project10PlusHours, name: '10+ Hackatime\nHours' },
			{ value: funnel.atLeast1Submission, name: 'At Least 1\nSubmission' },
			{ value: funnel.submitted10PlusHours, name: 'Submitted 10+\nHours' },
			{ value: funnel.atLeast1ApprovedHour, name: 'At Least 1\nApproved Hour' },
			{ value: funnel.approved10Plus, name: '10+ Approved\nHours' },
			{ value: funnel.approved60Plus, name: '60+ Approved\nHours' },
		];

		const w = funnelEl.clientWidth;
		const h = funnelEl.clientHeight || 420;
		const dark = isDark();
		const fill = '#3b82f6';
		const labelColor = dark ? '#e2e8f0' : '#334155';
		const dimLabel = dark ? '#94a3b8' : '#64748b';

		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svg.setAttribute('width', String(w));
		svg.setAttribute('height', String(h));
		svg.style.display = 'block';
		funnelEl.appendChild(svg);

		const n = stages.length;
		const headerH = 40;
		const footerH = 44;
		const bodyTop = headerH;
		const bodyBottom = h - footerH;
		const bodyH = bodyBottom - bodyTop;
		const midY = bodyTop + bodyH / 2;
		const maxHalfH = bodyH / 2;
		const colW = w / n;
		const minHalfH = 2;

		// Compute half-heights for each stage
		const halfHeights = stages.map((s) => {
			const ratio = total > 0 ? s.value / total : 0;
			return Math.max(minHalfH, ratio * maxHalfH);
		});

		// Draw filled polygon connecting all stages
		const topPoints: string[] = [];
		const bottomPoints: string[] = [];
		for (let i = 0; i < n; i++) {
			const cx = colW * i + colW / 2;
			topPoints.push(`${cx},${midY - halfHeights[i]}`);
			bottomPoints.push(`${cx},${midY + halfHeights[i]}`);
		}
		const polyPoints = [...topPoints, ...bottomPoints.reverse()].join(' ');
		const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
		polygon.setAttribute('points', polyPoints);
		polygon.setAttribute('fill', fill);
		polygon.setAttribute('opacity', '0.85');
		svg.appendChild(polygon);

		// Draw stage divider lines, header labels, footer labels
		for (let i = 0; i < n; i++) {
			const cx = colW * i + colW / 2;
			const leftX = colW * i;
			const pct = total > 0 ? ((stages[i].value / total) * 100).toFixed(2) : '0.00';

			// Vertical divider lines (except first)
			if (i > 0) {
				const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
				line.setAttribute('x1', String(leftX));
				line.setAttribute('y1', String(bodyTop));
				line.setAttribute('x2', String(leftX));
				line.setAttribute('y2', String(bodyBottom));
				line.setAttribute('stroke', dark ? '#475569' : '#cbd5e1');
				line.setAttribute('stroke-width', '1');
				line.setAttribute('stroke-dasharray', '3,3');
				line.setAttribute('opacity', '0.5');
				svg.appendChild(line);
			}

			// Header: stage name
			const headerLines = stages[i].name.split('\n');
			for (let li = 0; li < headerLines.length; li++) {
				const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
				text.setAttribute('x', String(cx));
				text.setAttribute('y', String(8 + li * 14));
				text.setAttribute('text-anchor', 'middle');
				text.setAttribute('dominant-baseline', 'hanging');
				text.setAttribute('fill', labelColor);
				text.setAttribute('font-size', '11');
				text.setAttribute('font-weight', '600');
				text.textContent = headerLines[li];
				svg.appendChild(text);
			}

			// Footer: percentage
			const pctText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
			pctText.setAttribute('x', String(cx));
			pctText.setAttribute('y', String(bodyBottom + 14));
			pctText.setAttribute('text-anchor', 'middle');
			pctText.setAttribute('fill', dimLabel);
			pctText.setAttribute('font-size', '11');
			pctText.textContent = `${pct} %`;
			svg.appendChild(pctText);

			// Footer: count
			const countText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
			countText.setAttribute('x', String(cx));
			countText.setAttribute('y', String(bodyBottom + 30));
			countText.setAttribute('text-anchor', 'middle');
			countText.setAttribute('fill', labelColor);
			countText.setAttribute('font-size', '12');
			countText.setAttribute('font-weight', '700');
			countText.textContent = stages[i].value.toLocaleString();
			svg.appendChild(countText);
		}

		// Y-axis label (left side)
		const yLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
		yLabel.setAttribute('x', String(4));
		yLabel.setAttribute('y', String(midY));
		yLabel.setAttribute('text-anchor', 'start');
		yLabel.setAttribute('dominant-baseline', 'middle');
		yLabel.setAttribute('fill', dimLabel);
		yLabel.setAttribute('font-size', '11');
		yLabel.textContent = String(total);
		svg.appendChild(yLabel);

		const ySubLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
		ySubLabel.setAttribute('x', String(4));
		ySubLabel.setAttribute('y', String(midY + 14));
		ySubLabel.setAttribute('text-anchor', 'start');
		ySubLabel.setAttribute('dominant-baseline', 'middle');
		ySubLabel.setAttribute('fill', dimLabel);
		ySubLabel.setAttribute('font-size', '10');
		ySubLabel.textContent = 'user_count';
		svg.appendChild(ySubLabel);
	}

	function renderLineChart(
		el: HTMLDivElement | null,
		data: DataPoint[],
		color: string,
		areaColor: string,
		suffix = '',
	) {
		const chart = initChart(el);
		if (!chart) return;

		const hasData = data && data.length > 0;
		const emptyLabels = Array.from({ length: 30 }, (_, i) => {
			const d = new Date();
			d.setDate(d.getDate() - 29 + i);
			return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
		});

		chart.setOption({
			backgroundColor: bgColor(),
			grid: { left: 45, right: 12, top: 10, bottom: 24 },
			xAxis: {
				type: 'category',
				data: hasData ? data.map((d) => d.date.slice(5)) : emptyLabels,
				axisLabel: { color: dimColor(), fontSize: 10 },
				axisLine: { lineStyle: { color: gridColor() } },
				axisTick: { show: false },
			},
			yAxis: {
				type: 'value',
				axisLabel: { color: dimColor(), fontSize: 10, formatter: `{value}${suffix}` },
				splitLine: { lineStyle: { color: gridColor(), type: 'dashed' } },
				axisLine: { show: false },
				min: 0,
				max: hasData ? undefined : 100,
			},
			tooltip: hasData ? {
				trigger: 'axis',
				formatter: (params: any) => {
					const p = params[0];
					return `${p.axisValue}<br/>${p.value}${suffix}`;
				},
			} : { show: false },
			series: [{
				type: 'line',
				data: hasData ? data.map((d) => d.value) : [],
				smooth: true,
				symbol: 'circle',
				symbolSize: 5,
				lineStyle: { color, width: 2 },
				itemStyle: { color },
				areaStyle: { color: areaColor },
			}],
		});
	}

	function renderUtmChart() {
		if (!stats || stats.utm.sources.length === 0) return;
		const chart = initChart(utmEl);
		if (!chart) return;

		const data = stats.utm.sources;
		const dark = isDark();

		const shippedColor = dark ? '#6d28d9' : '#6d28d9';
		const onboardedColor = dark ? '#a78bfa' : '#a78bfa';
		const remainderColor = dark ? '#475569' : '#e2e8f0';

		const shippedData = data.map((d) => d.shipped10HoursCount);
		const onboardedOnlyData = data.map((d) =>
			Math.max(0, d.onboardedCount - d.shipped10HoursCount),
		);
		const notOnboardedData = data.map((d) => Math.max(0, d.count - d.onboardedCount));

		const segmentLabel = (value: number, total: number) => {
			if (!value || !total) return '';
			const pct = (value / total) * 100;
			return pct >= 8 ? `${value} (${pct.toFixed(0)}%)` : '';
		};

		chart.setOption({
			backgroundColor: bgColor(),
			grid: { left: 120, right: 60, top: 32, bottom: 8 },
			legend: {
				top: 0,
				textStyle: { color: dimColor(), fontSize: 10 },
				itemWidth: 14,
				itemHeight: 8,
				data: ['Shipped 10+ hrs', 'Onboarded', 'Not onboarded'],
			},
			xAxis: {
				type: 'value',
				axisLabel: { color: dimColor(), fontSize: 10 },
				splitLine: { lineStyle: { color: gridColor(), type: 'dashed' } },
				axisLine: { show: false },
			},
			yAxis: {
				type: 'category',
				data: data.map((d) => d.source),
				axisLabel: { color: textColor(), fontSize: 11 },
				axisLine: { lineStyle: { color: gridColor() } },
				axisTick: { show: false },
				inverse: true,
			},
			tooltip: {
				trigger: 'axis',
				axisPointer: { type: 'shadow' },
				formatter: (params: any) => {
					const idx = params[0].dataIndex;
					const d = data[idx];
					const onboardedPct = d.count ? ((d.onboardedCount / d.count) * 100).toFixed(1) : '0.0';
					const shippedPct = d.count ? ((d.shipped10HoursCount / d.count) * 100).toFixed(1) : '0.0';
					return `<b>${escapeHtml(d.source)}</b><br/>`
						+ `Total: ${d.count}<br/>`
						+ `Onboarded: ${d.onboardedCount} (${onboardedPct}%)<br/>`
						+ `Shipped 10+ hrs: ${d.shipped10HoursCount} (${shippedPct}%)`;
				},
			},
			series: [
				{
					name: 'Shipped 10+ hrs',
					type: 'bar',
					stack: 'utm',
					data: shippedData,
					barWidth: 22,
					itemStyle: { color: shippedColor },
					label: {
						show: true,
						position: 'inside',
						color: '#fff',
						fontSize: 10,
						fontWeight: 600,
						formatter: (p: any) => segmentLabel(p.value, data[p.dataIndex].count),
					},
				},
				{
					name: 'Onboarded',
					type: 'bar',
					stack: 'utm',
					data: onboardedOnlyData,
					barWidth: 22,
					itemStyle: { color: onboardedColor },
					label: {
						show: true,
						position: 'inside',
						color: '#fff',
						fontSize: 10,
						fontWeight: 600,
						formatter: (p: any) => segmentLabel(p.value, data[p.dataIndex].count),
					},
				},
				{
					name: 'Not onboarded',
					type: 'bar',
					stack: 'utm',
					data: notOnboardedData,
					barWidth: 22,
					itemStyle: {
						color: remainderColor,
						borderRadius: [0, 3, 3, 0],
					},
					label: {
						show: true,
						position: 'right',
						color: dimColor(),
						fontSize: 11,
						formatter: (p: any) => String(data[p.dataIndex].count),
					},
				},
			],
		});
	}

	// Re-render on theme change
	$effect(() => {
		$theme;
		if (stats) tick().then(() => renderAll());
	});

	// Re-render only the hours distribution chart when its mode changes.
	$effect(() => {
		hoursDistMode;
		if (reviewStats) tick().then(() => renderHoursDistribution());
	});

	// Re-render only the user hours distribution chart when its mode changes.
	$effect(() => {
		userHoursDistMode;
		if (reviewStats) tick().then(() => renderUserHoursDistribution());
	});

	// Backend exposes a fresh `stats.projects` field with hackatime-link counts.
	// Cast via `any` so this still typechecks before `pnpm --filter admin generate:api`
	// regenerates the schema.
	const projectCounts = $derived<{ total: number; withHackatime: number; withoutHackatime: number } | null>(
		stats ? ((stats as any).projects ?? null) : null,
	);
</script>

<!-- Program Header -->
<div class="relative h-[160px] w-full overflow-hidden bg-ds-banner">
	<div
		class="pointer-events-none absolute -inset-x-full -inset-y-[200%] -rotate-[19.5deg] opacity-15"
		class:invert={$theme === 'dark'}
		style="background-image: url('{asset('content/bg-pattern.svg')}'); background-size: 1000px 1000px; background-repeat: repeat;"
	></div>
	<img
		src={asset('logos/taiyaki.png')}
		alt="Taiyaki"
		class="absolute bottom-[25px] left-[24px] h-[45px] w-auto"
	/>
</div>

<div class="p-6">
	<div class="mx-auto max-w-6xl space-y-8">
		{#if hasRole(userRoles, 'admin', 'reviewer')}
			<div class="flex justify-end">
				<a
					href={resolve('review/stats')}
					class="inline-flex items-center gap-2 rounded-md border border-ds-border bg-ds-surface px-4 py-2 text-sm font-medium text-ds-text no-underline shadow-[var(--color-ds-shadow)] transition-colors hover:border-ds-accent hover:text-ds-accent"
				>
					Review Stats
				</a>
			</div>
		{/if}
		{#if loading}
			<div class="flex items-center justify-center h-64 text-ds-text-secondary">
				<p>Loading stats...</p>
			</div>
		{:else if error}
			<div class="flex flex-col items-center justify-center h-64 gap-2">
				<p class="text-ds-red">{error}</p>
				<Button onclick={() => loadStats()}>Retry</Button>
			</div>
		{:else if stats}
			<div class="flex gap-1.5 border-b border-ds-border">
				<button
					class="px-4 py-2 text-[12px] font-medium cursor-pointer transition-all duration-150 border-b-2 {homeTab === 'users'
						? 'border-ds-accent text-ds-accent'
						: 'border-transparent text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (homeTab = 'users')}>Users</button
				>
				<button
					class="px-4 py-2 text-[12px] font-medium cursor-pointer transition-all duration-150 border-b-2 {homeTab === 'dau'
						? 'border-ds-accent text-ds-accent'
						: 'border-transparent text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (homeTab = 'dau')}>DAU</button
				>
				<button
					class="px-4 py-2 text-[12px] font-medium cursor-pointer transition-all duration-150 border-b-2 {homeTab === 'signups'
						? 'border-ds-accent text-ds-accent'
						: 'border-transparent text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (homeTab = 'signups')}>Signups</button
				>
				<button
					class="px-4 py-2 text-[12px] font-medium cursor-pointer transition-all duration-150 border-b-2 {homeTab === 'projects'
						? 'border-ds-accent text-ds-accent'
						: 'border-transparent text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (homeTab = 'projects')}>Projects</button
				>
				<button
					class="px-4 py-2 text-[12px] font-medium cursor-pointer transition-all duration-150 border-b-2 {homeTab === 'hours'
						? 'border-ds-accent text-ds-accent'
						: 'border-transparent text-ds-text-secondary hover:text-ds-text'}"
					onclick={() => (homeTab = 'hours')}>Hours</button
				>
			</div>

			{#if homeTab === 'users'}
			<!-- 1. User Funnel -->
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">User Funnel</h2>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
					<div bind:this={funnelEl} style="height: 420px;"></div>
				</div>
			</section>

			<!-- 2. User Growth -->
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">User Growth</h2>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-3">
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Total Users</p>
						<p class="text-2xl font-bold text-ds-text">{formatCount(stats.userGrowth.totalUsers)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">New users in the past 7 days</p>
						<p class="text-2xl font-bold text-ds-text">{formatCount(stats.userGrowth.newLast7Days)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">New users in the past 30 days</p>
						<p class="text-2xl font-bold text-ds-text">{formatCount(stats.userGrowth.newLast30Days)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">% User growth in the past 7 days</p>
						<p class="text-2xl font-bold" class:text-green-600={stats.userGrowth.growthPercent >= 0} class:text-red-500={stats.userGrowth.growthPercent < 0}>
							{formatPercent(stats.userGrowth.growthPercent)}
						</p>
					</div>
				</div>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary mb-2">New Users (30d)</p>
					<div bind:this={userGrowthEl} style="height: 200px;"></div>
					{#if stats.historical.newSignups.length === 0}
						<p class="text-[10px] text-ds-text-secondary text-center mt-1">No historical data yet</p>
					{/if}
				</div>
			</section>

			{/if}

			{#if homeTab === 'dau'}
			<!-- 3. Daily Active Users -->
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">Daily Active Users</h2>
				<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-3">
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">DAUs yesterday</p>
						<p class="text-2xl font-bold text-ds-text">{formatCount(stats.dau.yesterday)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Avg. DAU in the past 7 days</p>
						<p class="text-2xl font-bold text-ds-text">{formatHours(stats.dau.avg7)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Avg. DAU in the past 30 days</p>
						<p class="text-2xl font-bold text-ds-text">{formatHours(stats.dau.avg30)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Avg. DAU % growth in the past 7 days</p>
						<p class="text-2xl font-bold" class:text-green-600={stats.dau.growthPercent7 >= 0} class:text-red-500={stats.dau.growthPercent7 < 0}>
							{formatPercent(stats.dau.growthPercent7)}
						</p>
					</div>
				</div>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)] mb-3">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary mb-2">DAU over time (30d)</p>
					<div bind:this={dauEl} style="height: 200px;"></div>
					{#if stats.historical.dau.length === 0}
						<p class="text-[10px] text-ds-text-secondary text-center mt-1">No historical data yet</p>
					{/if}
				</div>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)] mb-3">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary mb-2">Daily Hours Logged (30d)</p>
					<div bind:this={dailyHoursEl} style="height: 200px;"></div>
					{#if stats.historical.dailyHoursLogged.length === 0}
						<p class="text-[10px] text-ds-text-secondary text-center mt-1">No historical data yet</p>
					{/if}
				</div>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary mb-2">Daily Submissions Logged (30d)</p>
					<div bind:this={dailySubmissionsEl} style="height: 200px;"></div>
					{#if stats.historical.dailySubmissionsLogged.length === 0}
						<p class="text-[10px] text-ds-text-secondary text-center mt-1">No historical data yet</p>
					{/if}
				</div>
			</section>

			{/if}

			{#if homeTab === 'signups'}
			<!-- 6. Signups -->
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">Signups</h2>
				<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)] mb-3">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Total Signups</p>
					<p class="text-2xl font-bold text-ds-text">{formatCount(stats.signups.total)}</p>
				</div>
				<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary mb-2">Signups (30d)</p>
					<div bind:this={signupsEl} style="height: 180px;"></div>
					{#if stats.historical.newSignups.length === 0}
						<p class="text-[10px] text-ds-text-secondary text-center mt-1">No historical data yet</p>
					{/if}
				</div>
			</section>

			<!-- Projects tab -->
			{/if}

			{#if homeTab === 'projects'}
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">Hackatime Linkage</h2>
				{#if projectCounts}
				<div class="grid gap-3 sm:grid-cols-3">
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Total projects</p>
						<p class="text-2xl font-bold text-ds-text">{formatCount(projectCounts!.total)}</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">With Hackatime linked</p>
						<p class="text-2xl font-bold text-green-600">{formatCount(projectCounts!.withHackatime)}</p>
						<p class="text-[10px] text-ds-text-secondary">
							{projectCounts!.total > 0
								? `${((projectCounts!.withHackatime / projectCounts!.total) * 100).toFixed(1)}% of all projects`
								: '—'}
						</p>
					</div>
					<div class="space-y-1 rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Without Hackatime</p>
						<p class="text-2xl font-bold text-red-500">{formatCount(projectCounts!.withoutHackatime)}</p>
						<p class="text-[10px] text-ds-text-secondary">
							{projectCounts!.total > 0
								? `${((projectCounts!.withoutHackatime / projectCounts!.total) * 100).toFixed(1)}% of all projects`
								: '—'}
						</p>
					</div>
				</div>
				{:else}
					<div class="rounded-lg border border-ds-border bg-ds-surface p-6 text-center text-ds-text-secondary text-sm">
						Project counts unavailable. Regenerate the API schema after the backend deploy (<code>pnpm --filter admin generate:api</code>).
					</div>
				{/if}
			</section>
			{/if}

			{#if homeTab === 'hours'}
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">Hours</h2>
				{#if reviewStats}
					<div class="grid grid-cols-2 md:grid-cols-3 gap-3">
						<StatCard label="Tracked Hours" value={formatTotal(reviewStats.hours.trackedHours)} {loading} />
						<StatCard label="Un-submitted Hours" value={formatTotal(reviewStats.hours.unshippedHours)} {loading} />
						<StatCard label="Submitted Hours" value={formatTotal(reviewStats.hours.shippedHours)} {loading} />
						<StatCard label="Hours in Review" value={formatTotal(reviewStats.hours.hoursInReview)} {loading} />
						<StatCard
							label="Approved Hours"
							value={formatTotal(reviewStats.hours.approvedHours)}
							sublabel={`${formatTotal(reviewStats.hours.weightedGrants)} weighted grants`}
							{loading}
						/>
						<StatCard label="Rejected Hours" value={formatTotal(reviewStats.hours.rejectedHours)} {loading} />
					</div>

					<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)] mt-3">
						<div class="mb-2 flex items-center justify-between gap-2">
							<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">Project distribution by hours</p>
							<select
								bind:value={hoursDistMode}
								class="rounded-md border border-ds-border bg-ds-surface px-2 py-1 text-xs text-ds-text"
							>
								<option value="unshipped">Unshipped (incl. pending/approved)</option>
								<option value="shipped">Shipped but pending (incl. approved)</option>
								<option value="approved">Approved hours</option>
							</select>
						</div>
						<div bind:this={hoursDistributionEl} style="height: 220px;"></div>
					</div>

					<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)] mt-3">
						<div class="mb-2 flex items-center justify-between gap-2">
							<p class="text-[11px] font-semibold uppercase tracking-wide text-ds-text-secondary">User distribution by hours</p>
							<select
								bind:value={userHoursDistMode}
								class="rounded-md border border-ds-border bg-ds-surface px-2 py-1 text-xs text-ds-text"
							>
								<option value="tracked">Tracked hours</option>
								<option value="submitted">Submitted hours</option>
								<option value="submittedExcludingRejected">Submitted (excl. rejected)</option>
								<option value="approved">Approved hours</option>
							</select>
						</div>
						<div bind:this={userHoursDistributionEl} style="height: 220px;"></div>
					</div>
				{:else}
					<div class="rounded-lg border border-ds-border bg-ds-surface p-6 text-center text-ds-text-secondary text-sm">
						No review-stats data available.
					</div>
				{/if}
			</section>
			{/if}

			{#if homeTab === 'signups'}
			<!-- 7. UTM Sources -->
			<section>
				<h2 class="text-xs font-semibold uppercase tracking-wide text-ds-text-secondary mb-3">Referral Sources (UTM)</h2>
				{#if stats.utm.sources.length > 0}
					<div class="rounded-lg border border-ds-border bg-ds-surface p-4 shadow-[var(--color-ds-shadow)]">
						<div bind:this={utmEl} style="height: {Math.max(180, stats.utm.sources.length * 38 + 48)}px;"></div>
					</div>
				{:else}
					<div class="rounded-lg border border-ds-border bg-ds-surface p-6 text-center text-ds-text-secondary text-sm">
						No UTM data recorded yet.
					</div>
				{/if}
			</section>

			{/if}

			<!-- Action bar -->
			<div class="flex items-center gap-3 pt-2">
				<Button onclick={() => loadStats(true)} disabled={loading}>
					{loading ? 'Refreshing...' : 'Refresh stats'}
				</Button>
				{#if stats.generatedAt}
					<span class="text-xs text-ds-text-secondary">
						Data as of {new Date(stats.generatedAt).toLocaleTimeString()}
					</span>
				{/if}
			</div>
		{/if}
	</div>
</div>
