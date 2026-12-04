import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";

import type { TurnProcessGroup as ProcessGroup } from "../chat/turnProcess";
import { useThinkingPreview } from "../chat/useThinkingPreview";
import { useTurnElapsed } from "../chat/useTurnElapsed";
import { toolKind, type ToolRunItem } from "../chat/toolRuns";
import { ProcessDisclosure } from "./ProcessDisclosure";
import { ToolCallBlock } from "./ToolCallBlock";
import { ToolRun } from "./ToolRun";
import { TOOL_ICONS } from "./toolIcons";
import { Markdown } from "./Markdown";
import { ThinkingContent } from "./ThinkingContent";

/** A single stable turn header owns all reasoning and tool details. */
export function TurnProcessGroup({ group, running, outcome, durationLabel = uiI18n.t("shellContent:durationNotRecorded"), startedAt, expanded, onExpandedChange }: { group: ProcessGroup; durationLabel?: string; startedAt?: number; running: boolean; outcome?: string; expanded: boolean; onExpandedChange: (id: string, expanded: boolean) => void }) {
	useTranslation("shellContent");
	const active = running && !group.closed;
	const elapsed = useTurnElapsed(active, startedAt);
	const thinking = useThinkingPreview(group, active && expanded && !group.pending && group.activeKind === "thinking");
	const summary = active ? elapsed : durationLabel;
	const status = group.error ? uiI18n.t("shellContent:someCallsFailed") : !running && outcome === "error" ? uiI18n.t("shellContent:responseFailed") : group.pending && !active ? running ? uiI18n.t("shellContent:waitingForResults") : uiI18n.t("shellContent:noResultReceived") : !running && (outcome === "manual" || outcome === "aborted") ? uiI18n.t("shellContent:stopped") : !running && outcome === "length" ? uiI18n.t("shellContent:outputLengthLimitReached") : undefined;
	const nodes = [];
	for (let index = 0; index < group.entries.length; index++) {
		const entry = group.entries[index];
		const block = entry.block;
		const key = `${entry.messageId}:${entry.key}`;
		if (block.kind === "thinking") nodes.push(<div key={key} data-process-message-id={entry.messageId}><ProcessDisclosure className="thinking" icon="spark" label={<span className="process-count-label">{index === group.entries.length - 1 && thinking ? thinking : uiI18n.t("shellContent:reasoning")}</span>} summaryLabel={uiI18n.t("shellContent:reasoning")} collapseOnSpace><ThinkingContent text={block.text} showLabel={false} /></ProcessDisclosure></div>);
		else if (block.kind === "text") nodes.push(<div key={key} data-process-text={`${entry.messageId}:${entry.key}`} data-process-message-id={entry.messageId}><Markdown text={block.text} streaming={active} /></div>);
		else if (block.kind === "tool") {
			const items: ToolRunItem[] = [{ key: index, block, result: entry.result }];
			while (group.entries[index + 1]?.block.kind === "tool" && group.entries[index + 1].messageId === entry.messageId) {
				const next = group.entries[++index];
				if (next.block.kind === "tool") items.push({ key: index, block: next.block, result: next.result });
			}
			nodes.push(<div key={key} data-process-message-id={entry.messageId}>{items.length > 1 ? <ToolRun items={items} /> : <ToolCallBlock tool={block} result={entry.result} />}</div>);
		} else if (block.kind === "toolResult") nodes.push(<ProcessDisclosure key={key} className={`tool-result ${block.isError ? "err" : ""}`} icon={TOOL_ICONS[toolKind(block.name)]} label={uiI18n.t("shellContent:result")} status={block.isError ? uiI18n.t("shellContent:executionFailed") : undefined}><pre>{block.text}</pre></ProcessDisclosure>);
	}
	return <ProcessDisclosure className={`turn-process turn-process-head${active ? " is-active" : ""}${group.error ? " is-failed" : ""}`} label={<><span className="process-count-label">{summary}</span></>} summaryLabel={uiI18n.t(expanded ? "shellMessages:collapseProcess" : "shellMessages:expandProcess")} status={status && <span className={group.error || outcome === "error" ? "tool-state failed" : undefined}>{status}</span>} expanded={expanded} onExpandedChange={(value) => onExpandedChange(group.id, value)} collapseOnSpace>
		<div className="turn-process-body">{nodes.length ? nodes : <span className="muted">{uiI18n.t("shellContent:noReasoningOrToolCallsRecordedForThisTurn")}</span>}</div>
	</ProcessDisclosure>;
}
