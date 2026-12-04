import { toolRunSummary, type ToolRunItem } from "../chat/toolRuns";
import { ToolCallBlock } from "./ToolCallBlock";
import { TOOL_ICONS } from "./toolIcons";
import { ProcessDisclosure } from "./ProcessDisclosure";
import { ToolSummaryLabel } from "./ToolSummaryLabel";
import { Icon } from "./Icon";
import { useTranslation } from "../i18n/react";

/** Consecutive tool calls collapsed into one Codex-style line, expandable to the cards. */
export function ToolRun({ items }: { items: ToolRunItem[] }) {
	const { t } = useTranslation("tools");
	const summary = toolRunSummary(items);
	const status = summary.running ? <span className="tool-state running">{t("running")}</span> : summary.error ? <span className="tool-state failed"><Icon name="alert" size={13} />{t("failed")}</span> : undefined;
	return <ProcessDisclosure className={`tool-run ${summary.error ? "err" : ""}`} icon={TOOL_ICONS[summary.kind]} label={summary.plain ? <span className="tool-summary">{summary.label}</span> : <ToolSummaryLabel label={summary.label} actions={summary.actions} />} status={status}>
		<div className="tool-run-body">{items.map((item) => <ToolCallBlock key={item.key} tool={item.block} result={item.result} />)}</div>
	</ProcessDisclosure>;
}
