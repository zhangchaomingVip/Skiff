import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";
import { IconButton, Popover } from "./ui";
import type { VoyageMetrics } from "../chat/useVoyageMetrics";
import { gaugePosition } from "../chat/sailing";
import { formatDuration, formatTokens } from "../chat/usage";
import { costTooltip, formatCosts } from "../chat/cost";
import { cacheReading, formatLatency, formatPeakSpeed, netTokenUsage, turnInputPath } from "../chat/voyageBento";

const tokens = (value?: number) => value === undefined || !Number.isFinite(value) || value < 0 ? "—" : formatTokens(Math.round(value));
const exact = (value?: number) => value === undefined ? "—" : Math.round(value).toLocaleString(uiI18n.resolvedLanguage);
const elapsed = (value?: number) => value === undefined ? "—" : formatDuration(value);
const rate = (value?: number) => value === undefined ? "—" : `${value.toFixed(1)} tok/s`;

function Ledger({ rows }: { rows: [string, ReactNode][] }) {
	useTranslation("telemetryContent");
	return <dl className="voyage-telemetry-ledger">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function WeatherRing({ value, preparing = false, animate = false }: { value?: number; preparing?: boolean; animate?: boolean }) {
	useTranslation("telemetryContent");
	const gradient = useId();
	const progress = value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) * 100 : undefined;
	return <svg className={`voyage-weather-ring${preparing ? ` is-building${animate ? " is-preparing" : ""}` : progress === undefined ? " is-unknown" : ""}`} viewBox="0 0 32 32" width="54" height="54">
		<defs><linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="var(--voyage-cache-reading)" /><stop offset="1" stopColor="var(--voyage-mint)" /></linearGradient></defs>
		<circle className="voyage-weather-ring-track" cx="16" cy="16" r="12" />
		{preparing ? <circle className="voyage-weather-ring-preparation" cx="16" cy="16" r="12" pathLength="100" stroke={`url(#${gradient})`} strokeDasharray="4 6" /> : progress !== undefined && progress > 0 && <circle className="voyage-weather-ring-active" cx="16" cy="16" r="12" pathLength="100" stroke={`url(#${gradient})`} strokeLinecap="round" strokeDasharray={`${progress} 100`} transform="rotate(-90 16 16)" />}
	</svg>;
}

function ContextCapacity({ value }: { value?: number }) {
	useTranslation("telemetryContent");
	const progress = value !== undefined && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : undefined;
	return <div className={`voyage-weather-capacity${progress === undefined ? " is-unknown" : ""}`}>
		{progress !== undefined && <div className="voyage-weather-capacity-used" style={{ width: `${progress * 100}%` }} />}
	</div>;
}

function TokenTrend({ values }: { values: (number | undefined)[] }) {
	useTranslation("telemetryContent");
	const gradient = useId();
	const shape = turnInputPath(values);
	const current = shape.points.find((point) => point.turn === values.length);
	// Multi-turn values occupy y=5..29; center that band on the shared chart slot.
	const frameY = values.length > 1 && shape.points.length ? 1 : 0;
	const emptyY = shape.points.length && values.length > 1 ? 29 : 16;
	return <svg className="voyage-weather-spark" viewBox={`0 ${frameY} 100 32`} preserveAspectRatio="none">
		<defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--voyage-sky)" stopOpacity=".25" /><stop offset="1" stopColor="var(--voyage-sky)" stopOpacity="0" /></linearGradient></defs>
		{shape.area && <path className="voyage-weather-spark-area" d={shape.area} fill={`url(#${gradient})`} />}
		{shape.line ? <path className="voyage-weather-spark-line" d={shape.line} vectorEffect="non-scaling-stroke" /> : <path className="voyage-weather-spark-empty" d={`M4 ${emptyY} H96`} vectorEffect="non-scaling-stroke" />}
		{current && <circle className="voyage-weather-spark-halo" cx={current.x} cy={current.y} r="4" />}
		{shape.markers.map((point) => <circle key={point.turn} className={`voyage-weather-spark-point${point.turn === values.length ? " is-current" : ""}`} cx={point.x} cy={point.y} r="1.8" />)}
	</svg>;
}

function WeatherCard({ name, icon, label, value, unit, summary, description, tone = "", retained = false, children, details, detailTitle }: {
	name: string; icon: IconName; label: string; value: string; unit?: string; summary: [ReactNode, ReactNode]; description?: string; tone?: string; retained?: boolean; children: ReactNode; details: ReactNode; detailTitle: string;
}) {
	useTranslation("telemetryContent");
	const panelId = useId();
	const anchor = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return <section className={`voyage-weather-card voyage-weather-${name} ${tone}${open ? " is-open" : ""}`} aria-label={label}>
		<h2><Icon name={icon} size={12} /><span>{label}</span>{retained && <span className="voyage-weather-pending" id={`${panelId}-reading`} title={uiI18n.t("telemetryContent:showingTheLatestReadingWhileWaitingForThisTurn")} role="status"><Icon name="clock" size={11} /><span className="sr-only">{uiI18n.t("telemetryContent:showingTheLatestReadingWhileWaitingForThisTurn")}</span></span>}</h2>
		<div className="voyage-weather-reading"><strong>{value}</strong>{unit && <small>{unit}</small>}</div>
		<div className="voyage-weather-viz" aria-hidden="true">{children}</div>
		<p className="voyage-weather-summary">{summary.map((part, index) => <span key={index}>{part}</span>)}</p>
		{description && <span className="sr-only" id={`${panelId}-description`}>{description}</span>}
		<button ref={anchor} type="button" className="voyage-weather-trigger" title={description} aria-label={uiI18n.t("details:metricDetails", { label })} aria-describedby={[retained ? `${panelId}-reading` : "", description ? `${panelId}-description` : ""].filter(Boolean).join(" ") || undefined} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((value) => !value)}><span className="sr-only">{uiI18n.t("details:viewMetric", { label })}</span></button>
		{open && createPortal(<Popover anchor={anchor} onClose={close} id={panelId} className="voyage-telemetry-popover" aria-label={detailTitle}>
			<header className="voyage-telemetry-head"><h3>{detailTitle}</h3><IconButton size="compact" variant="ghost" aria-label={uiI18n.t("telemetryContent:closeMetricDetails")} onClick={close}><Icon name="close" size={14} /></IconButton></header>
			{retained && <p className="voyage-telemetry-pending">{uiI18n.t("telemetryContent:theCardShowsTheLatestReadingDetailsBelowShow")}</p>}
			{details}
		</Popover>, anchor.current?.closest("dialog") ?? document.body)}
	</section>;
}

export function VoyageBento({ metrics }: { metrics: VoyageMetrics }) {
	useTranslation("telemetryContent");
	const { turn, telemetry } = metrics;
	const { display } = metrics;
	const process = telemetry.turn;
	const usage = telemetry.usage;
	const { total, input: totalInput, output, reasoning, cacheRead, cacheWrite, newInput: fresh, cost } = turn;
	const savings = metrics.cacheSavings;
	const hit = totalInput !== undefined && totalInput > 0 && cacheRead !== undefined ? Math.max(0, Math.min(1, cacheRead / totalInput)) : undefined;
	const speed = metrics.streaming ? metrics.speed : metrics.averageSpeed;
	const shownSpeed = display.speed?.value ?? speed;
	const shownTokens = display.tokens ?? { total, input: totalInput, output, fresh, steps: process.steps, trend: telemetry.inputTrend };
	const shownCache = display.cache ?? { input: totalInput, read: cacheRead, write: cacheWrite };
	const { hit: shownHit, preparing: cachePreparing } = cacheReading(shownCache.input, shownCache.read, shownCache.write);
	const shownContext = display.context ?? { used: metrics.context, limit: metrics.limit, ratio: metrics.ratio };
	const position = gaugePosition(shownSpeed ?? 0);
	const avgTtft = telemetry.session.avgTtftMs;
	const shownTtft = display.speed ? display.speed.ttftMs : metrics.ttftMs;
	const shownPeak = display.speed ? display.speed.peakSpeed : metrics.peakSpeed;
	const speedSummary: [string, string] = [uiI18n.t("details:firstToken", { latency: formatLatency(shownTtft) }), formatPeakSpeed(shownPeak)];
	const netUsage = netTokenUsage(shownTokens.fresh, shownTokens.output);
	const tokenSummary: [ReactNode, ReactNode] = [<><span className="voyage-token-part">{uiI18n.t("telemetryContent:output")}{tokens(shownTokens.output)}</span><span className="voyage-token-separator"> · </span><span className="voyage-token-part">{uiI18n.t("telemetryContent:freshInput")}{tokens(shownTokens.fresh)}</span></>, <><span className="voyage-token-part">{uiI18n.t("telemetryContent:totalThroughput")}{tokens(shownTokens.total)}</span>{" "}<span className="voyage-token-part">{uiI18n.t("telemetryContent:includingCache")}</span></>];
	const tokenDescription = uiI18n.t("details:tokenDescription", { turn: display.retained.tokens ? uiI18n.t("telemetryContent:latestTurn") : uiI18n.t("telemetryContent:thisTurn"), net: tokens(netUsage), total: tokens(shownTokens.total), steps: shownTokens.steps, fresh: tokens(shownTokens.fresh), turns: shownTokens.trend.length });
	const previousInput = telemetry.inputTrend[telemetry.inputTrend.length - 2];
	const currentInput = telemetry.inputTrend[telemetry.inputTrend.length - 1];
	const inputDelta = currentInput !== undefined && previousInput !== undefined ? currentInput - previousInput : undefined;
	const contextKnown = shownContext.used !== undefined && shownContext.limit !== undefined;
	const contextWarning = metrics.context !== undefined && metrics.limit !== undefined && metrics.ratio > .8;
	const composition = telemetry.composition;
	const contextSummary: [string, string] = [uiI18n.t("details:contextUsed", { tokens: tokens(shownContext.used) }), uiI18n.t("details:contextLimit", { tokens: tokens(shownContext.limit) })];
	const cacheSummary: [string, string] = [uiI18n.t("details:cacheWrite", { tokens: tokens(shownCache.write) }), uiI18n.t("details:cacheRead", { tokens: tokens(shownCache.read) })];
	const modelMs = metrics.timeline ? Math.max(0, metrics.timeline.durationMs - metrics.timeline.toolMs) : undefined;
	const toolMs = metrics.timeline?.toolMs;
	const durationMs = metrics.timeline?.durationMs;
	const timingShare = (ms?: number) => ms === undefined || !durationMs ? "—" : `${Math.round(ms / durationMs * 100)}%`;
	const compositionValue = (value?: number) => value === undefined ? "—" : `~${exact(value)} tok`;
	return <div className="voyage-telemetry">
		<div className="voyage-weather-grid" role="group" aria-label={uiI18n.t("telemetryContent:voyageDashboard")}>
			<WeatherCard name="speed" icon="gauge" label={uiI18n.t("telemetryContent:inferenceSpeed")} value={shownSpeed === undefined ? "—" : shownSpeed.toFixed(1)} unit="tok/s" summary={speedSummary} retained={display.retained.speed} detailTitle={uiI18n.t("telemetryContent:turnTiming")} details={<>
				<Ledger rows={[[uiI18n.t("telemetryContent:modelTimeReasoningOutput"), elapsed(modelMs)], [uiI18n.t("telemetryContent:toolTime"), elapsed(toolMs)], [uiI18n.t("telemetryContent:timeToFirstToken"), formatLatency(metrics.ttftMs)], [uiI18n.t("telemetryContent:meanTimeToFirstToken"), formatLatency(avgTtft)], [uiI18n.t("telemetryContent:turnOutputSpeed"), rate(metrics.averageSpeed)], [uiI18n.t("telemetryContent:weightedChatOutputSpeed"), rate(telemetry.session.averageSpeed)], [uiI18n.t("telemetryContent:turnPeakSpeed"), rate(metrics.peakSpeed)]]} />
				<p className="voyage-telemetry-note">{uiI18n.t("telemetryContent:speedMeasuresVisibleOutputOnlyExcludingReasoningAndTools")}{metrics.averageEstimated || metrics.streaming ? uiI18n.t("telemetryContent:currentlyEstimated") : uiI18n.t("telemetryContent:calibratedAgainstReportedUsage")}{uiI18n.t("details:speedNote", { latencyTurns: telemetry.session.latencyTurns, speedTurns: telemetry.session.speedTurns })}</p>
			</>}>
				<svg className="voyage-weather-gauge" viewBox="0 -20 112 56">
					<path className="voyage-weather-arc" d="M10 31 A46 46 0 0 1 102 31" pathLength="100" />
					<g className="voyage-weather-ticks">{Array.from({ length: 13 }, (_, index) => <line key={index} x1="56" y1="-15" x2="56" y2={index % 3 === 0 ? "-10" : "-12"} transform={`rotate(${-90 + index * 15} 56 31)`} />)}</g>
					<g className="voyage-weather-needle" style={{ transform: `rotate(${-90 + position * 180}deg)` }}><path d="M56 31 L56 -6" /><circle cx="56" cy="-6" r="2.5" /></g>
					<circle className="voyage-weather-hub" cx="56" cy="31" r="3" />
				</svg>
			</WeatherCard>
			<WeatherCard name="tokens" icon="tokens" label={uiI18n.t("telemetryContent:tokenUsage")} value={netUsage === undefined ? "—" : `+${tokens(netUsage)}`} unit="tok" summary={tokenSummary} description={tokenDescription} retained={display.retained.tokens} detailTitle={uiI18n.t("telemetryContent:turnProgressAndUsage")} details={<>
				<div className="voyage-telemetry-input-highlight"><span>{uiI18n.t("telemetryContent:uncachedInputIncludingWrites")}</span><strong>{tokens(fresh)} tok</strong></div>
				<p className="voyage-telemetry-note">{uiI18n.t("details:usageNote", { steps: process.steps })}</p>
				<Ledger rows={[[uiI18n.t("telemetryContent:chatTurnsAgentSteps"), `${process.turns} / ${process.steps}`], [uiI18n.t("telemetryContent:reportedTotalSteps"), `${process.reportedSteps} / ${process.steps}`], [uiI18n.t("telemetryContent:totalToolCalls"), exact(process.calls)], [uiI18n.t("telemetryContent:succeededFailedUnfinished"), `${process.succeeded} / ${process.failed} / ${process.unresolved}`], [uiI18n.t("telemetryContent:turnElapsedTime"), elapsed(process.durationMs)], [uiI18n.t("telemetryContent:uncachedInputIncludingWrites"), exact(fresh)], [uiI18n.t("telemetryContent:inputChangeFromPreviousTurn"), inputDelta === undefined ? "—" : `${inputDelta > 0 ? "+" : ""}${exact(inputDelta)} tok`], [uiI18n.t("telemetryContent:cacheReads"), exact(cacheRead)], [uiI18n.t("telemetryContent:outputIncludingReasoning"), exact(output)], [uiI18n.t("telemetryContent:reasoningPortion"), exact(reasoning)], [uiI18n.t("telemetryContent:totalTokens"), exact(total)]]} />
				<div className="voyage-telemetry-subhead">{uiI18n.t("telemetryContent:turnTimeAllocation")}</div><div className="voyage-telemetry-timebar" aria-hidden="true"><i style={{ width: timingShare(modelMs) === "—" ? "0%" : timingShare(modelMs) }} /><i style={{ width: timingShare(toolMs) === "—" ? "0%" : timingShare(toolMs) }} /></div>
				<Ledger rows={[[uiI18n.t("telemetryContent:modelTools"), `${timingShare(modelMs)} / ${timingShare(toolMs)}`]]} />
				<div className="voyage-telemetry-subhead">{uiI18n.t("telemetryContent:chatTotals")}</div>
				<Ledger rows={[[uiI18n.t("telemetryContent:chatTurnsAgentSteps"), `${telemetry.session.turns} / ${telemetry.session.steps}`], [uiI18n.t("telemetryContent:totalRunningTime"), elapsed(telemetry.session.durationMs)], [uiI18n.t("telemetryContent:uncachedInputIncludingWrites"), exact(telemetry.usageKnown ? usage.input + usage.cacheWrite : undefined)], [uiI18n.t("telemetryContent:outputIncludingReasoning"), exact(metrics.sessionTokens === undefined ? undefined : usage.output)], [uiI18n.t("telemetryContent:totalTokens"), exact(metrics.sessionTokens)]]} />
				<p className="voyage-telemetry-note">{uiI18n.t("details:trendNote", { turns: process.timedTurns })}{metrics.streaming ? uiI18n.t("telemetryContent:usageIsEstimatedWhileGeneratingAndCalibratedWhenComplete") : process.reportedSteps < process.steps ? uiI18n.t("telemetryContent:usageIncludesReportedRequestsOnly") : ""}</p>
			</>}>
				<TokenTrend values={shownTokens.trend} />
			</WeatherCard>
			<WeatherCard name="context" icon="layers" label={uiI18n.t("telemetryContent:contextWindow")} value={contextKnown ? `${(shownContext.ratio * 100).toFixed(1)}%` : "—"} summary={contextSummary} tone={contextKnown && shownContext.ratio > .8 ? "is-warning" : ""} retained={display.retained.context} detailTitle={uiI18n.t("telemetryContent:estimatedContextComposition")} details={<>
				<Ledger rows={[[uiI18n.t("telemetryContent:currentContextWindow"), `${exact(metrics.context)} / ${exact(metrics.limit)}`], [uiI18n.t("telemetryContent:systemPrompt"), uiI18n.t("telemetryContent:notReportedSeparately")], [uiI18n.t("telemetryContent:toolDefinitions"), uiI18n.t("telemetryContent:notReportedSeparately")], [uiI18n.t("telemetryContent:systemToolDefinitionsAndOtherOverhead"), compositionValue(composition?.overhead)], [uiI18n.t("telemetryContent:conversationTextIncludingReasoning"), compositionValue(composition?.conversation)], [uiI18n.t("telemetryContent:toolCallsAndResults"), compositionValue(composition?.toolResults)]]} />
			<p className="voyage-telemetry-note">{uiI18n.t("telemetryContent:source")}{metrics.contextSource === "pi" ? uiI18n.t("telemetryContent:engineContextSnapshot") : metrics.contextSource === "last-request" ? uiI18n.t("telemetryContent:latestModelRequest") : metrics.contextSource === "claude" ? uiI18n.t("telemetryContent:claudeCliReport") : metrics.contextSource === "local-estimate" ? uiI18n.t("telemetryContent:localTextEstimate") : uiI18n.t("telemetryContent:noData")}{uiI18n.t("telemetryContent:compositionIsEstimatedFromVisibleTextTheRestIs")}{composition?.scaled ? uiI18n.t("telemetryContent:scaledProportionallyToTheCurrentTotalAfterCompaction") : uiI18n.t("telemetryContent:imagesAndOtherNontextContentMayBeCountedAs")}{contextWarning ? uiI18n.t("telemetryContent:over80UsedConsiderStartingANewChat") : ""}</p>
			</>}>
				<ContextCapacity value={contextKnown ? shownContext.ratio : undefined} />
			</WeatherCard>
			<WeatherCard name="cache" icon="refresh" label={uiI18n.t("telemetryContent:cache")} value={cachePreparing ? uiI18n.t("telemetryContent:preparing") : shownHit === undefined ? "—" : `${(shownHit * 100).toFixed(1)}%`} unit={cachePreparing ? undefined : uiI18n.t("telemetryContent:hit")} summary={cacheSummary} description={cachePreparing ? uiI18n.t("details:cachePreparing", { tokens: tokens(shownCache.write) }) : undefined} tone={cachePreparing ? "is-building" : shownHit === undefined || shownHit === 0 ? "is-quiet" : shownHit > .7 ? "is-saving" : ""} retained={display.retained.cache} detailTitle={uiI18n.t("telemetryContent:turnCacheCosts")} details={<>
				<Ledger rows={[[uiI18n.t("telemetryContent:totalInputIncludingCache"), exact(totalInput)], [uiI18n.t("telemetryContent:cacheReadsReuse"), exact(cacheRead)], [uiI18n.t("telemetryContent:cacheWrites"), exact(cacheWrite)], [uiI18n.t("telemetryContent:uncachedInputIncludingWrites"), exact(fresh)], [uiI18n.t("telemetryContent:cacheHitRate"), hit === undefined ? "—" : `${(hit * 100).toFixed(2)}%`], [uiI18n.t("telemetryContent:estimatedCost"), formatCosts(cost, 6)], [uiI18n.t("telemetryContent:costSavings"), savings === undefined ? "—" : `${(savings * 100).toFixed(2)}%`], [uiI18n.t("telemetryContent:totalChatCost"), formatCosts(metrics.sessionCost, 6)]]} />
				<div className="voyage-telemetry-subhead">{uiI18n.t("telemetryContent:chatCache")}</div>
				<Ledger rows={[[uiI18n.t("telemetryContent:totalCacheReads"), exact(telemetry.usageKnown ? usage.cacheRead : undefined)], [uiI18n.t("telemetryContent:overallHitRate"), telemetry.usageKnown && usage.inputTotal > 0 ? `${(usage.hitRate * 100).toFixed(2)}%` : "—"], [uiI18n.t("telemetryContent:totalCostSavings"), telemetry.sessionCacheSavings === undefined ? "—" : `${(telemetry.sessionCacheSavings * 100).toFixed(2)}%`]]} />
				<p className="voyage-telemetry-note">{costTooltip(cost)}{uiI18n.t("telemetryContent:hitRateCacheReadsTotalInputSavingsCompareThe")}{savings === undefined ? uiI18n.t("telemetryContent:savingsAreUnavailableWithMissingPricesDuringGenerationOr") : ""}</p>
			</>}>
				<WeatherRing value={shownHit} preparing={cachePreparing} animate={metrics.streaming && !display.retained.cache} />
			</WeatherCard>
		</div>
	</div>;
}
