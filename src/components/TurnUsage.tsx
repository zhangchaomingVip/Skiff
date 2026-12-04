import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ChatMessage } from "../chat/types";
import { completedAtTooltip, formatCompletedAt, formatTokens, summarizeUsage } from "../chat/usage";
import { costTooltip, formatCosts, summarizeCosts } from "../chat/cost";
import { useModelContext } from "../chat/modelContext";
import { Popover } from "./ui";
import { Icon } from "./Icon";

/** Icon-only message details; accounting stays inside the grouped panel. */
export function TurnUsage({ message, messages }: { message: ChatMessage; messages?: ChatMessage[] }) {
	useTranslation("telemetryContent");
	const { pricingModels, models, current } = useModelContext();
	const usage = useMemo(() => summarizeUsage(messages ?? [message]), [messages, message]);
	const cost = useMemo(() => summarizeCosts(messages ?? [message], pricingModels ?? models ?? [], current), [messages, message, pricingModels, models, current]);
	const newInput = usage.input + usage.cacheWrite;
	const hasUsage = (messages ?? [message]).some((entry) => !!entry.usage);
	const routeMessage = message.routeSnapshot || message.model || message.provider ? message : [...(messages ?? [message])].reverse().find((entry) => entry.routeSnapshot || entry.model || entry.provider) ?? message;
	const snapshot = routeMessage.routeSnapshot;
	const info = (pricingModels ?? models ?? []).find((model) => model.id === routeMessage.model && (!routeMessage.provider || model.provider === routeMessage.provider));
	// Missing historical identity must stay unknown even when a model is selected.
	const routeModel = info;
	const modelName = snapshot?.modelId ?? routeModel?.modelId ?? routeMessage.model ?? routeModel?.id ?? uiI18n.t("telemetryContent:unknownModel");
	const relayName = snapshot?.relayName ?? routeModel?.providerName ?? routeMessage.provider ?? routeModel?.provider ?? uiI18n.t("telemetryContent:unknownRelay");
	const account = snapshot ? snapshot.billingAccountId : routeModel?.billingAccountId;
	const relayLabel = `${relayName}${account?.trim() ? uiI18n.t("details:account", { account: account.trim() }) : ""}`;
	const modelCharacters = Array.from(modelName);
	const abbreviateModel = modelCharacters.length > 30;
	const preciseCost = formatCosts(cost, 6);
	const amount = formatCosts(cost, 4);
	const hitRate = (usage.hitRate * 100).toFixed(1);
	const hitTone = usage.hitRate >= 0.9 ? "high" : usage.hitRate < 0.7 ? "low" : "";
	const [open, setOpen] = useState(false);
	const [copyStatus, setCopyStatus] = useState<"" | "model" | "cost" | "failed">("");
	const trigger = useRef<HTMLButtonElement>(null);
	const copyTimer = useRef<ReturnType<typeof setTimeout>>();
	const panelId = useId();
	const close = () => setOpen(false);
	useEffect(() => () => clearTimeout(copyTimer.current), []);
	const copy = async (text: string, label: "model" | "cost") => {
		try { await navigator.clipboard.writeText(text); setCopyStatus(label); }
		catch { setCopyStatus("failed"); }
		clearTimeout(copyTimer.current);
		copyTimer.current = setTimeout(() => setCopyStatus(""), 2000);
	};
	return <div className="turn-usage" data-open={open || undefined}>
		<button type="button" ref={trigger} className="usage-trigger" aria-label={hasUsage ? uiI18n.t("details:turnDetails", { tokens: formatTokens(usage.total) }) : uiI18n.t("telemetryContent:messageDetails")} title={uiI18n.t("telemetryContent:messageDetails")} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((value) => !value)}><Icon name="more" size={16} /></button>
		{open && <Popover anchor={trigger} onClose={close} id={panelId} className="usage-popover" gap={6} aria-label={hasUsage ? uiI18n.t("telemetryContent:tokenUsageForThisTurn") : uiI18n.t("telemetryContent:messageDetails")}>
			<section className="usage-group usage-turn">
				<p className="usage-group-head"><span>{uiI18n.t("telemetryContent:turnUsage")}</span><b>{hasUsage ? `${formatTokens(usage.total)} tok` : uiI18n.t("telemetryContent:notRecorded")}</b></p>
				{hasUsage && <dl className="usage-metrics">
					<div className="usage-metric sub"><dt>{uiI18n.t("telemetryContent:freshInput")}</dt><dd className="usage-new">+{formatTokens(newInput)}</dd></div>
					<div className="usage-metric sub"><dt>{uiI18n.t("telemetryContent:output")}</dt><dd>{formatTokens(usage.output)}</dd></div>
					<div className="usage-metric sub"><dt>{uiI18n.t("telemetryContent:cacheHit")}</dt><dd className={hitTone ? `usage-hit-${hitTone}` : undefined}>{hitRate}%</dd></div>
				</dl>}
			</section>
			<section className="usage-group usage-system">
				<dl className="usage-metrics">
					<div className="usage-metric"><dt>{uiI18n.t("telemetryContent:relay")}</dt><dd><span className="usage-relay" title={relayLabel}>{relayLabel}</span></dd></div>
					<div className="usage-metric"><dt>{uiI18n.t("telemetryContent:model")}</dt><dd><button type="button" className="usage-model" title={modelName} aria-label={uiI18n.t("details:copyModel", { name: modelName })} onClick={() => void copy(modelName, "model")}><span className={`usage-model-label${abbreviateModel ? " is-truncated" : ""}`}>{abbreviateModel ? <><span className="usage-model-head">{modelCharacters.slice(0, 16).join("")}</span><span>…</span><span className="usage-model-tail">{modelCharacters.slice(-13).join("")}</span></> : modelName}</span>{copyStatus === "model" && <Icon name="check" size={14} />}</button></dd></div>
					<div className="usage-metric"><dt>{uiI18n.t("telemetryContent:cost")}</dt><dd><button type="button" className="usage-cost" title={preciseCost === "—" ? costTooltip(cost) : uiI18n.t("details:preciseCost", { cost: preciseCost })} aria-label={preciseCost === "—" ? costTooltip(cost) : uiI18n.t("telemetryContent:copyCost")} disabled={preciseCost === "—"} onClick={() => void copy(preciseCost, "cost")}>{preciseCost === "—" ? costTooltip(cost) : amount}{copyStatus === "cost" && <Icon name="check" size={14} />}</button></dd></div>
				</dl>
			</section>
		</Popover>}
		{message.timestamp !== undefined && <time className="usage-time" dateTime={new Date(message.timestamp).toISOString()} title={completedAtTooltip(message.timestamp)}>{formatCompletedAt(message.timestamp)}</time>}
		<span className="sr-only" role="status">{copyStatus === "model" ? uiI18n.t("details:modelCopied") : copyStatus === "cost" ? uiI18n.t("details:costCopied") : copyStatus === "failed" ? uiI18n.t("details:copyFailed") : ""}</span>
	</div>;
}
