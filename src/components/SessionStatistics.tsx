import { displayDate, displayNumber, displayPercent } from "../i18n/displayFormat";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { RuntimeOffer } from "../chat/modelOffers";
import { cacheHitRate, codexStatisticsTargets, collectStatistics, groupStatistics, heatLevel, kindLabels, rangeStart, readSessionStatistics, showCost, statisticsCalendar, statisticsTargets, statisticsTrend, summarizeStatistics, totalTokens, type GroupBy, type StatisticsProjection, type StatisticsRange, type Totals, type UsageRecord } from "../chat/sessionStatistics";
import { formatTokens } from "../chat/usage";
import type { Conversation, Project } from "../chat/workspace";
import type { WorkspaceMode } from "../workbench/workspaceMode";
import { Icon } from "./Icon";
import { Button, SegmentedControl } from "./ui";
import "./session-statistics.css";

export type SessionStatisticsProps = {
	chats: readonly Conversation[];
	projects: readonly Project[];
	offers: readonly RuntimeOffer[];
	/** The workbench that opened the panel only picks the first scene; switching stays inside the page. */
	workspaceMode?: WorkspaceMode;
};
const number = { format: displayNumber };
const percent = { format: displayPercent };
const dateTime = { format: (at: number) => displayDate(at, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) };
const views = [{ value: "records", get label() { return uiI18n.t("telemetryContent:records"); } }, { value: "project", get label() { return uiI18n.t("telemetryContent:byProject"); } }, { value: "provider", get label() { return uiI18n.t("telemetryContent:byProvider"); } }, { value: "model", get label() { return uiI18n.t("telemetryContent:byModel"); } }] as const;
const scenes = [{ value: "code", get label() { return uiI18n.t("telemetryContent:code"); } }, { value: "design", get label() { return uiI18n.t("telemetryContent:design"); } }, { value: "all", get label() { return uiI18n.t("telemetryContent:allActivity"); } }] as const;
const metrics = [{ value: "tokens", label: "Tokens" }, { value: "request", get label() { return uiI18n.t("telemetryContent:requests"); } }, { value: "turn", get label() { return uiI18n.t("telemetryContent:codexTurns"); } }, { value: "image", get label() { return uiI18n.t("telemetryContent:images"); } }, { value: "video", get label() { return uiI18n.t("telemetryContent:videos"); } }] as const;
const dimensions = { get project() { return uiI18n.t("telemetryContent:project"); }, get provider() { return uiI18n.t("telemetryContent:provider"); }, get model() { return uiI18n.t("telemetryContent:model"); } };
const statuses: Record<string, string> = { get error() { return uiI18n.t("telemetryContent:failed"); }, get aborted() { return uiI18n.t("telemetryContent:stopped"); }, get length() { return uiI18n.t("telemetryContent:lengthLimitReached"); }, get toolUse() { return uiI18n.t("telemetryContent:toolCall"); }, get stop() { return uiI18n.t("telemetryContent:completed"); }, get running() { return uiI18n.t("telemetryContent:inProgress"); }, get incomplete() { return uiI18n.t("telemetryContent:disconnected"); } };
const pageSize = 25;
type Metric = typeof metrics[number]["value"];
type Scene = typeof scenes[number]["value"];
const sceneMetrics: Record<Scene, Metric[]> = { code: ["tokens", "request", "turn"], design: ["image", "video"], all: metrics.map(({ value }) => value) };
const isConversation = (row: UsageRecord) => row.kind === "request" || row.kind === "turn";
const inScene = (row: UsageRecord, scene: Scene) => scene === "all" || (scene === "design" ? !isConversation(row) : isConversation(row));
const costNote = (totals: Totals) => [totals.unpriced ? uiI18n.t("details:unpriced", { count: totals.unpriced }) : "", totals.estimates ? uiI18n.t("details:estimates", { count: totals.estimates }) : ""].filter(Boolean).join(" · ");

export function SessionStatistics({ chats, projects, offers, workspaceMode }: SessionStatisticsProps) {
	useTranslation("telemetryContent");
	const targets = JSON.stringify(statisticsTargets(chats, projects));
	const codexTargets = JSON.stringify(codexStatisticsTargets(chats));
	const hasCodex = codexTargets !== "[]";
	const [snapshot, setSnapshot] = useState<{ data: StatisticsProjection; at: number }>();
	const [error, setError] = useState(false);
	const [loading, setLoading] = useState(true);
	const [revision, setRevision] = useState(0);
	const [range, setRange] = useState<StatisticsRange>("30");
	const [project, setProject] = useState("");
	const [provider, setProvider] = useState("");
	const [view, setView] = useState<typeof views[number]["value"]>("records");
	const [scene, setScene] = useState<Scene>(() => workspaceMode === "design" ? "design" : workspaceMode === "code" ? "code" : "all");
	const [metric, setMetric] = useState<Metric>(() => workspaceMode === "design" ? "image" : "tokens");
	const [page, setPage] = useState(0);
	useEffect(() => {
		let current = true;
		setError(false); setLoading(true);
		void readSessionStatistics(JSON.parse(targets), JSON.parse(codexTargets)).then((data) => {
			if (current) setSnapshot({ data, at: Date.now() });
		}, () => { if (current) setError(true); }).finally(() => { if (current) setLoading(false); });
		return () => { current = false; };
	}, [targets, codexTargets, revision]);
	useEffect(() => { setPage(0); }, [range, project, provider, view, scene]);

	const rows = useMemo(() => snapshot ? collectStatistics(snapshot.data, chats, projects, offers) : [], [snapshot, chats, projects, offers, uiI18n.resolvedLanguage]);
	// Code counts model requests, design counts finished media jobs, and all keeps the full log.
	const sceneRows = useMemo(() => rows.filter((row) => inScene(row, scene)), [rows, scene]);
	const projectsList = useMemo(() => groupStatistics(sceneRows, "project"), [sceneRows]);
	const providersList = useMemo(() => groupStatistics(sceneRows, "provider"), [sceneRows]);
	const chosenProject = projectsList.some((option) => option.key === project) ? project : "";
	const chosenProvider = providersList.some((option) => option.key === provider) ? provider : "";
	const availableMetrics = metrics.filter(({ value }) => sceneMetrics[scene].includes(value) && (value !== "turn" || hasCodex));
	const now = snapshot?.at ?? Date.now();
	const start = rangeStart(range, now);
	// The calendar is a fixed year overview, so it only follows the subject filters, not the time range.
	const scoped = useMemo(() => sceneRows.filter((row) => (!chosenProject || row.project.key === chosenProject)
		&& (!chosenProvider || row.provider.key === chosenProvider)), [sceneRows, chosenProject, chosenProvider]);
	const filtered = useMemo(() => scoped.filter((row) => start === undefined || (row.at !== undefined && row.at >= start && row.at <= now)), [scoped, start, now]);
	const totals = useMemo(() => summarizeStatistics(filtered), [filtered]);
	const groups = useMemo(() => view === "records" ? [] : groupStatistics(filtered, view), [filtered, view]);
	const hit = cacheHitRate(totals.tokens);
	const skipped = snapshot ? [snapshot.data.skippedSessions ? uiI18n.t("details:skippedChats", { count: snapshot.data.skippedSessions }) : "", snapshot.data.skippedMedia ? uiI18n.t("details:skippedMedia", { count: snapshot.data.skippedMedia }) : ""].filter(Boolean).join("、") : "";
	const listingCount = view === "records" ? filtered.length : groups.length;
	const pageCount = Math.ceil(listingCount / pageSize);
	const shownPage = Math.min(page, Math.max(0, pageCount - 1));
	const from = shownPage * pageSize;
	const to = Math.min(from + pageSize, listingCount);
	const usageTotal = totalTokens(totals.tokens);
	const hasMediaCost = Object.keys(totals.cost).length > 0;
	const displayCount = (count: number) => snapshot ? number.format(count) : "—";
	const clearFilters = () => { setRange("all"); setProject(""); setProvider(""); };
	const selectScene = (next: Scene) => { setScene(next); setMetric(next === "design" ? "image" : "tokens"); };
	const stats = scene === "design" ? [
		{ label: uiI18n.t("telemetryContent:imagesGenerated"), value: displayCount(totals.image) },
		{ label: uiI18n.t("telemetryContent:videosGenerated"), value: displayCount(totals.video) },
		hasMediaCost
			? { label: uiI18n.t("telemetryContent:generationCost"), value: showCost(totals.cost) }
			: { label: uiI18n.t("telemetryContent:generationJobs"), value: displayCount(totals.image + totals.video) },
	] : [
		{ label: hasCodex ? uiI18n.t("telemetryContent:piRequests") : uiI18n.t("telemetryContent:chatRequests"), value: displayCount(totals.request) },
		...(hasCodex ? [{ label: uiI18n.t("telemetryContent:codexTurns"), value: displayCount(totals.turn) }] : []),
		{ label: uiI18n.t("telemetryContent:tokensUsed"), value: totals.usageRows ? formatTokens(usageTotal) : "—" },
		{ label: uiI18n.t("telemetryContent:knownCost"), value: showCost(totals.cost) },
		{ label: uiI18n.t("telemetryContent:cacheHitRate"), value: hit === undefined ? "—" : percent.format(hit) },
		...(scene === "all" ? [
			{ label: uiI18n.t("telemetryContent:imagesGenerated"), value: displayCount(totals.image) },
			{ label: uiI18n.t("telemetryContent:videosGenerated"), value: displayCount(totals.video) },
		] : []),
	];
	const emptyState = !rows.length ? uiI18n.t("telemetryContent:noChatOrGenerationRecordsYet")
		: !sceneRows.length ? (scene === "design" ? uiI18n.t("telemetryContent:noImageOrVideoGenerationRecordsYet") : uiI18n.t("telemetryContent:noChatRequestRecordsYet"))
		: uiI18n.t("telemetryContent:noRecordsMatchTheseFilters");

	return <section className="settings-page statistics-page" aria-labelledby="statistics-title" aria-busy={loading}>
		<header className="statistics-header">
			<div className="statistics-heading"><h2 id="statistics-title">{uiI18n.t("telemetryContent:chatStatistics")}</h2>
				<Button variant="secondary" size="compact" disabled={loading} onClick={() => setRevision((value) => value + 1)}><Icon name="refresh" size={14} />{uiI18n.t("telemetryContent:refresh")}</Button></div>
			<div className="statistics-modes"><SegmentedControl label={uiI18n.t("telemetryContent:statisticsView")} options={[...scenes]} value={scene} onChange={selectScene} /></div>
		</header>
		<div className="statistics-filters">
			<select aria-label={uiI18n.t("telemetryContent:dateRange")} value={range} onChange={(event) => setRange(event.target.value as StatisticsRange)}><option value="7">{uiI18n.t("telemetryContent:last7Days")}</option><option value="30">{uiI18n.t("telemetryContent:last30Days")}</option><option value="90">{uiI18n.t("telemetryContent:last90Days")}</option><option value="all">{uiI18n.t("telemetryContent:allTime")}</option></select>
			<select aria-label={uiI18n.t("telemetryContent:project")} value={chosenProject} onChange={(event) => setProject(event.target.value)}><option value="">{uiI18n.t("telemetryContent:allProjects")}</option>{projectsList.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select>
			<select aria-label={uiI18n.t("telemetryContent:provider")} value={chosenProvider} onChange={(event) => setProvider(event.target.value)}><option value="">{uiI18n.t("telemetryContent:allProviders")}</option>{providersList.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select>
		</div>
		{loading && <p className="statistics-notice" role="status">{uiI18n.t("telemetryContent:readingLocalRecords")}</p>}
		{error && <p className="statistics-notice" role="alert">{uiI18n.t("telemetryContent:couldNotReadChatStatistics")}{snapshot ? uiI18n.t("telemetryContent:showingTheLastSuccessfullyLoadedData") : ""}{uiI18n.t("telemetryContent:clickRefreshToTryAgain")}</p>}
		{!!totals.incomplete && <p className="statistics-notice" role="status">{uiI18n.t("details:incompleteTurns", { count: totals.incomplete })}</p>}
		<div className="statistics-card">
			<dl className="statistics-kpis" data-count={stats.length} aria-label={uiI18n.t("telemetryContent:statisticsOverview")}>
				{stats.map((stat) => <Stat key={stat.label} label={stat.label} value={stat.value} />)}
			</dl>
			{snapshot && <Trend rows={filtered} range={range} now={now} metric={metric} options={availableMetrics} onMetric={setMetric} />}
			{snapshot && <CalendarHeatmap rows={scoped} now={now} metric={metric} options={availableMetrics} onMetric={setMetric} />}
			</div>
		<div className="statistics-card statistics-log">
			<div className="statistics-log-heading"><SegmentedControl label={uiI18n.t("telemetryContent:groupRecords")} options={[...views]} value={view} onChange={setView} /><span className="statistics-caption">{snapshot ? view === "records" ? uiI18n.t("details:records", { count: listingCount }) : uiI18n.t("details:groups", { count: listingCount }) : ""}</span></div>
			{snapshot && !listingCount && <div className="statistics-empty"><p>{emptyState}</p>{!!sceneRows.length && <Button variant="ghost" size="compact" onClick={clearFilters}>{uiI18n.t("telemetryContent:clearFilters")}</Button>}</div>}
			{listingCount > 0 && <div className="statistics-scroll" role="region" aria-label={uiI18n.t("telemetryContent:statisticsRecordsTable")} tabIndex={0}>
				{view === "records"
					? scene === "design" ? <MediaTable rows={filtered.slice(from, to)} /> : <RequestTable rows={filtered.slice(from, to)} scene={scene} />
					: <GroupTable groups={groups.slice(from, to)} by={view} scene={scene} onFilter={view === "project" ? setProject : view === "provider" ? setProvider : undefined} />}
			</div>}
			{pageCount > 1 && <div className="statistics-pager"><span className="statistics-caption">{uiI18n.t("details:pagination", { page: shownPage + 1, total: pageCount, from: number.format(from + 1), to: number.format(to) })}</span><Button size="compact" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>{uiI18n.t("telemetryContent:previousPage")}</Button><Button size="compact" disabled={shownPage + 1 >= pageCount} onClick={() => setPage(shownPage + 1)}>{uiI18n.t("telemetryContent:nextPage")}</Button></div>}
		</div>
		{hasCodex && scene !== "design" && <p className="statistics-footnote">{uiI18n.t("telemetryContent:codexCountsOnlyTurnsStartedBySkiffAfterTracking")}</p>}
		<p className="statistics-footnote">{(scene === "design"
			? uiI18n.t("telemetryContent:generationRecordsCountSuccessfulLocalJobsOnlyExcludingImported")
			: scene === "code"
				? uiI18n.t("telemetryContent:requestCountsReflectModelResponsesSavedInTheLog")
				: uiI18n.t("telemetryContent:requestCountsReflectLoggedModelResponsesIncludingFailuresAnd")) + (skipped ? uiI18n.t("details:skipped", { skipped }) : "")}</p>
	</section>;
}

function Stat({ label, value }: { label: string; value: string }) {
	useTranslation("telemetryContent");
	return <div className="statistics-stat"><dt>{label}</dt><dd>{value}</dd></div>;
}

const dateLabel = { format: (at: number) => displayDate(at, { year: "numeric", month: "long", day: "numeric" }) };
const weekdayLabel = { format: (at: number) => displayDate(at, { weekday: "short" }) };
const fullDay = (at: number) => `${dateLabel.format(at)} ${weekdayLabel.format(at)}`;
const heatWeekdays = () => [uiI18n.t("telemetryContent:mon"), uiI18n.t("telemetryContent:wed"), uiI18n.t("telemetryContent:fri"), uiI18n.t("telemetryContent:sun")];
const heatLevels = [1, 2, 3, 4];

/** Re-render on container resize so a clamped tooltip keeps following the layout. */
function useResizeTick(element: RefObject<HTMLElement | null>) {
	const [tick, setTick] = useState(0);
	useEffect(() => {
		const node = element.current;
		if (!node) return;
		const observer = new ResizeObserver(() => setTick((value) => value + 1));
		observer.observe(node);
		return () => observer.disconnect();
	}, [element]);
	return tick;
}

function Trend({ rows, range, now, metric, options, onMetric }: { rows: UsageRecord[]; range: StatisticsRange; now: number; metric: Metric; options: { value: Metric; label: string }[]; onMetric: (metric: Metric) => void }) {
	useTranslation("telemetryContent");
	const { monthly, points } = useMemo(() => statisticsTrend(rows, range, now), [rows, range, now, uiI18n.resolvedLanguage]);
	const values = points.map(({ totals }) => metric === "tokens" ? totalTokens(totals.tokens) : totals[metric]);
	const [hover, setHover] = useState<number>();
	const rootRef = useRef<HTMLDivElement>(null);
	const plotRef = useRef<HTMLDivElement>(null);
	const tipRef = useRef<HTMLDivElement>(null);
	const [tipX, setTipX] = useState(0);
	// Observe the stable root: the plot itself unmounts while a filter has no data.
	const resizeTick = useResizeTick(rootRef);
	const maximum = values.reduce((max, value) => Math.max(max, value), 0);
	const middle = Math.round(maximum / 2);
	const label = metrics.find(({ value }) => value === metric)!.label;
	const scale = (value: number) => metric === "tokens" ? formatTokens(value) : number.format(value);
	const index = Math.min(hover ?? points.length - 1, points.length - 1);
	const describe = (position: number) => `${points[position]?.label ?? ""} · ${metric === "tokens" ? `${number.format(values[position] ?? 0)} Tokens` : uiI18n.t(`details:${metric}Count`, { count: values[position] ?? 0 })}`;
	const step = Math.max(1, Math.ceil((points.length - 1) / 5));
	const labels = points.filter((_, position) => position === 0 || position === points.length - 1 || (position % step === 0 && points.length - position > step / 2));
	const barHeight = (position: number) => values[position] ? Math.max(1, (100 * values[position]) / maximum) : 0;
	const tipLeft = Math.min(94, Math.max(6, ((index + 0.5) / points.length) * 100));
	// A keyboard-focused bubble must not push the settings pane into a horizontal scroll.
	useLayoutEffect(() => {
		const plot = plotRef.current, tip = tipRef.current;
		if (!plot || !tip) { setTipX(0); return; }
		const bounds = plot.getBoundingClientRect();
		const width = tip.offsetWidth;
		const natural = bounds.left + (bounds.width * tipLeft) / 100 - width / 2;
		const next = Math.min(Math.max(natural, bounds.left + 2), bounds.right - 2 - width) - natural;
		setTipX((previous) => Math.abs(previous - next) < 0.5 ? previous : next);
	}, [tipLeft, hover, points.length, resizeTick]);
	return <div ref={rootRef} className="statistics-trend">
		<div className="statistics-trend-heading"><h3>{uiI18n.t("details:trendTitle", { label })} · {monthly ? uiI18n.t("telemetryContent:monthly") : uiI18n.t("telemetryContent:daily")}</h3><SegmentedControl label={uiI18n.t("telemetryContent:trendMetric")} options={[...options]} value={metric} onChange={onMetric} /></div>
		{maximum > 0 ? <div className="statistics-chart"><div className="statistics-scale" aria-hidden="true"><span>{scale(maximum)}</span><span>{middle > 0 && middle !== maximum ? scale(middle) : ""}</span><span>0</span></div>
			<div className="statistics-plot">
				<div ref={plotRef} className="statistics-plot-chart">
					<svg viewBox={`0 0 ${points.length * 10} 100`} preserveAspectRatio="none" role="img" aria-label={uiI18n.t("details:trendAria", { label })} tabIndex={0} onPointerLeave={() => setHover(undefined)} onKeyDown={(event) => {
						if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
						event.preventDefault(); setHover(Math.max(0, Math.min(points.length - 1, index + (event.key === "ArrowLeft" ? -1 : 1))));
					}}>
						{points.map(({ key }, position) => { const height = barHeight(position); return <g key={key} onPointerEnter={() => setHover(position)} data-active={position === index}>
							<title>{describe(position)}</title><rect className="statistics-chart-hit" x={position * 10} width="10" height="100" /><rect className="statistics-chart-bar" x={position * 10 + 1} y={100 - height} width="8" height={height} rx="1" />
						</g>; })}
					</svg>
					{hover !== undefined && <div ref={tipRef} className="statistics-tooltip" style={{ left: `${tipLeft}%`, top: `calc(${100 - barHeight(index)}% - 6px)`, "--tip-x": `${tipX}px` } as CSSProperties}>{describe(index)}</div>}
				</div>
				<div className="statistics-chart-dates" aria-hidden="true">{labels.map(({ key, label }) => <span key={key}>{label}</span>)}</div>
			</div><p className="statistics-caption statistics-chart-value" aria-live="polite">{describe(index)}</p>
		</div> : <p className="statistics-empty">{uiI18n.t("details:emptyTrend", { label })}</p>}
	</div>;
}

function CalendarHeatmap({ rows, now, metric, options, onMetric }: { rows: UsageRecord[]; now: number; metric: Metric; options: { value: Metric; label: string }[]; onMetric: (metric: Metric) => void }) {
	useTranslation("telemetryContent");
	const { days, weeks, maximum } = useMemo(() => statisticsCalendar(rows, now, metric), [rows, now, metric]);
	const [hover, setHover] = useState<number>();
	const [shift, setShift] = useState(0);
	const heatRef = useRef<HTMLDivElement>(null);
	const tipRef = useRef<HTMLDivElement>(null);
	const resizeTick = useResizeTick(heatRef);
	const label = metrics.find(({ value }) => value === metric)!.label;
	const day = hover === undefined ? undefined : days[hover];
	const metricDetail = (totals: Totals) => {
		const primary = metric === "tokens" ? `${formatTokens(totalTokens(totals.tokens))} Tokens`
			: metric === "request" ? uiI18n.t("details:requestCount", { count: totals.request })
			: metric === "turn" ? uiI18n.t("details:turnCount", { count: totals.turn })
			: metric === "image" ? uiI18n.t("details:imageCount", { count: totals.image }) : uiI18n.t("details:videoCount", { count: totals.video });
		const parts = [primary];
		// A media day reads better when the other kind is shown next to the selected one.
		if (metric === "image" && totals.video) parts.push(uiI18n.t("details:videoCount", { count: totals.video }));
		if (metric === "video" && totals.image) parts.push(uiI18n.t("details:imageCount", { count: totals.image }));
		if (metric !== "request" && totals.request) parts.push(uiI18n.t("details:requestCount", { count: totals.request }));
		if (metric !== "turn" && totals.turn) parts.push(uiI18n.t("details:turnCount", { count: totals.turn }));
		// Media records carry no price, so only the request metrics surface a cost here.
		if ((metric === "tokens" || metric === "request") && Object.keys(totals.cost).length) parts.push(showCost(totals.cost));
		return parts.join(" · ");
	};
	const monthLabels = useMemo(() => {
		const starts = new Map<number, number>();
		for (const item of days) if (!starts.has(item.week)) starts.set(item.week, item.at);
		const labels: { key: string; column: number; span: number; text: string }[] = [];
		let month = -1;
		for (let week = 0; week < weeks; week++) {
			const at = starts.get(week);
			if (at === undefined) continue;
			const date = new Date(at);
			const index = date.getFullYear() * 12 + date.getMonth();
			if (index === month) continue;
			month = index;
			// Skip a label that would collide with the previous one; its span simply absorbs the month.
			const last = labels[labels.length - 1];
			if (last && week + 2 - last.column < 3) continue;
			labels.push({ key: String(index), column: week + 2, span: 1, text: displayDate(date, { month: "short" }) });
		}
		for (const [index, item] of labels.entries()) item.span = (labels[index + 1]?.column ?? weeks + 2) - item.column;
		return labels;
	}, [days, weeks, uiI18n.resolvedLanguage]);
	// The tooltip is a child of the hovered cell, so it tracks that cell; nudge it back inside the grid at the edges.
	useLayoutEffect(() => {
		const heat = heatRef.current, tip = tipRef.current, cell = tip?.parentElement;
		if (!heat || !tip || !cell) { setShift(0); return; }
		const heatRect = heat.getBoundingClientRect();
		const cellRect = cell.getBoundingClientRect();
		const width = tip.offsetWidth;
		const natural = cellRect.left + cellRect.width / 2 - width / 2;
		const next = Math.min(Math.max(natural, heatRect.left + 2), heatRect.right - 2 - width) - natural;
		setShift((previous) => Math.abs(previous - next) < 0.5 ? previous : next);
	}, [hover, days, resizeTick]);
	return <div className="statistics-trend statistics-calendar">
		<div className="statistics-trend-heading"><h3>{uiI18n.t("details:calendarTitle", { label })}</h3><SegmentedControl label={uiI18n.t("telemetryContent:calendarMetric")} options={[...options]} value={metric} onChange={onMetric} /></div>
		<div ref={heatRef} className="statistics-heatmap" role="img" aria-label={uiI18n.t("details:calendarAria", { label })} tabIndex={0} onPointerLeave={() => setHover(undefined)} onKeyDown={(event) => {
			if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
			event.preventDefault();
			const delta = event.key === "ArrowLeft" ? -7 : event.key === "ArrowRight" ? 7 : event.key === "ArrowUp" ? -1 : 1;
			setHover(Math.max(0, Math.min(days.length - 1, (hover ?? days.length - 1) + delta)));
		}} style={{ "--statistics-weeks": weeks } as CSSProperties}>
			{monthLabels.map((item) => <span key={item.key} className="statistics-heatmap-month" style={{ gridColumn: `${item.column} / span ${item.span}` }} aria-hidden="true">{item.text}</span>)}
			{heatWeekdays().map((text, index) => <span key={text} className="statistics-heatmap-weekday" style={{ gridRow: index * 2 + 2 }} aria-hidden="true">{text}</span>)}
			{days.map((item, position) => <div key={item.key} className="statistics-heatmap-cell" style={{ gridColumn: item.week + 2, gridRow: item.weekday + 2 }} data-level={heatLevel(item.value, maximum)} data-active={position === hover} onPointerEnter={() => setHover(position)}>
				{position === hover && <div ref={tipRef} className="statistics-heatmap-tip" style={{ "--tip-shift": `${shift}px` } as CSSProperties}>
					<strong>{fullDay(item.at)}</strong><span>{metricDetail(item.totals)}</span>
				</div>}
			</div>)}
		</div>
		<div className="statistics-heatmap-foot"><p className="statistics-sr-only" aria-live="polite">{day ? `${fullDay(day.at)} · ${metricDetail(day.totals)}` : ""}</p><span className="statistics-heatmap-legend" aria-hidden="true">{uiI18n.t("telemetryContent:less")}{heatLevels.map((level) => <i key={level} data-level={level} />)}{uiI18n.t("telemetryContent:more")}</span></div>
	</div>;
}

function RequestTable({ rows, scene }: { rows: UsageRecord[]; scene: Scene }) {
	useTranslation("telemetryContent");
	return <table className="statistics-table"><caption className="statistics-sr-only">{scene === "all" ? uiI18n.t("telemetryContent:modelRequestsAndGenerationRecords") : uiI18n.t("telemetryContent:modelRequestRecords")}</caption><thead><tr>{[scene === "all" ? uiI18n.t("telemetryContent:timeType") : uiI18n.t("telemetryContent:timeStatus"), uiI18n.t("telemetryContent:projectChat"), uiI18n.t("telemetryContent:providerModel"), uiI18n.t("telemetryContent:freshInput"), uiI18n.t("telemetryContent:output"), uiI18n.t("telemetryContent:cacheReadWrite"), uiI18n.t("telemetryContent:cost")].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead><tbody>
		{rows.map((row) => {
			const detail = isConversation(row)
				? [scene === "all" || row.kind === "turn" ? kindLabels[row.kind] : "", row.status ? statuses[row.status] : "", row.durationMs !== undefined ? uiI18n.t("details:seconds", { seconds: (row.durationMs / 1000).toFixed(1) }) : ""].filter(Boolean).join(" · ")
				: kindLabels[row.kind];
			return <tr key={row.id}><td>{row.at === undefined ? uiI18n.t("telemetryContent:unknownTime") : dateTime.format(row.at)}{detail && <small>{detail}</small>}</td>
				<td>{row.project.label}{row.chatTitle && <small>{row.chatTitle}</small>}</td><td>{row.provider.label}<small>{row.model.label}</small></td>
				<td>{row.tokens ? number.format(row.tokens.input) : "—"}{row.incomplete && <small>{uiI18n.t("telemetryContent:incompleteUsage")}</small>}</td><td>{row.tokens ? number.format(row.tokens.output) : "—"}</td><td>{row.tokens ? `${number.format(row.tokens.cacheRead)} / ${number.format(row.tokens.cacheWrite)}` : "—"}</td>
				<td>{!isConversation(row) ? "—" : row.cost ? showCost(row.cost) : uiI18n.t("telemetryContent:unpriced")}{row.cost && row.estimated && <small>{uiI18n.t("telemetryContent:estimatedAtCurrentPrices")}</small>}</td></tr>;
		})}
	</tbody></table>;
}

/** Media jobs have no token accounting, so the design scene gets its own columns. */
function MediaTable({ rows }: { rows: UsageRecord[] }) {
	useTranslation("telemetryContent");
	return <table className="statistics-table"><caption className="statistics-sr-only">{uiI18n.t("telemetryContent:imageAndVideoGenerationRecords")}</caption><thead><tr>{[uiI18n.t("telemetryContent:timeType"), uiI18n.t("telemetryContent:project"), uiI18n.t("telemetryContent:service"), uiI18n.t("telemetryContent:model"), uiI18n.t("telemetryContent:status")].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead><tbody>
		{rows.map((row) => <tr key={row.id}>
			<td>{row.at === undefined ? uiI18n.t("telemetryContent:unknownTime") : dateTime.format(row.at)}<small>{kindLabels[row.kind]}</small></td>
			<td>{row.project.label}</td><td>{row.provider.label}</td><td>{row.model.label}</td><td>{uiI18n.t("telemetryContent:completed2")}</td></tr>)}
	</tbody></table>;
}

const groupColumns: Record<Scene, string[]> = {
	get code() { return [uiI18n.t("telemetryContent:requests"), "Tokens", uiI18n.t("telemetryContent:cacheHitRate"), uiI18n.t("telemetryContent:knownCost")]; },
	get design() { return [uiI18n.t("telemetryContent:images"), uiI18n.t("telemetryContent:videos"), uiI18n.t("telemetryContent:total")]; },
	get all() { return [uiI18n.t("telemetryContent:requests"), "Tokens", uiI18n.t("telemetryContent:cacheHitRate"), uiI18n.t("telemetryContent:knownCost"), uiI18n.t("telemetryContent:images"), uiI18n.t("telemetryContent:videos")]; },
};

function GroupTable({ groups, by, scene, onFilter }: { groups: ReturnType<typeof groupStatistics>; by: GroupBy; scene: Scene; onFilter?: (key: string) => void }) {
	useTranslation("telemetryContent");
	const hasCodex = scene !== "design" && groups.some(group => group.totals.turn > 0);
	return <table className="statistics-table"><caption className="statistics-sr-only">{uiI18n.t("details:groupTitle", { dimension: dimensions[by] })}</caption><thead><tr>{[dimensions[by], ...(hasCodex ? [uiI18n.t("telemetryContent:codexTurns")] : []), ...groupColumns[scene]].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead><tbody>
		{groups.map(({ key, label, totals }) => { const hit = cacheHitRate(totals.tokens); return <tr key={key}>
			<th scope="row">{onFilter ? <Button className="statistics-group-link" variant="ghost" size="compact" aria-label={uiI18n.t("details:filterDimension", { dimension: dimensions[by], label })} onClick={() => onFilter(key)}>{label}</Button> : label}</th>
			{hasCodex && <td>{number.format(totals.turn)}</td>}
			{scene !== "design" && <>
				<td>{number.format(totals.request)}</td><td>{totals.usageRows ? number.format(totalTokens(totals.tokens)) : "—"}</td><td>{hit === undefined ? "—" : percent.format(hit)}</td><td>{showCost(totals.cost)}{costNote(totals) && <small>{costNote(totals)}</small>}</td>
			</>}
			{scene !== "code" && <>
				<td>{number.format(totals.image)}</td><td>{number.format(totals.video)}</td>{scene === "design" && <td>{number.format(totals.image + totals.video)}</td>}
			</>}
		</tr>; })}
	</tbody></table>;
}
