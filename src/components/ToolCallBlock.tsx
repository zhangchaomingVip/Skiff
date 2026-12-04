import { i18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import type { ContentBlock } from "../chat/types";
import { toolKind, toolCallSummary, toolTarget } from "../chat/toolRuns";
import { commandRowTitle } from "../chat/commandSummary";
import { TOOL_ICONS } from "./toolIcons";
import { ProcessDisclosure } from "./ProcessDisclosure";
import { ToolSummaryLabel } from "./ToolSummaryLabel";
import { ToolDetailSection, ToolDetailText } from "./ToolDetailSection";
import { ToolSearchResults } from "./ToolSearchResults";
import { Icon } from "./Icon";
import { useMemo } from "react";
import { parseSearchDetails } from "../chat/toolDetails";
import { browserOutcomeLabel } from "../browser/toolDetails";
import { ImagePreview } from "./ImagePreview";

type Tool = Extract<ContentBlock, { kind: "tool" }>;
type Result = Extract<ContentBlock, { kind: "toolResult" }>;

const CWD_KEYS = ["cwd", "workdir", "working_dir", "directory", "dir"] as const;

export function ToolCallBlock({ tool, result }: { tool: Tool; result?: Result }) {
	useTranslation("tools");
	let args: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(tool.argsText);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
	} catch { /* Partial JSON while streaming. */ }
	const command = typeof args.command === "string" ? args.command : undefined;
	const name = tool.name.toLowerCase();
	const browser = name === "browser";
	const kind = toolKind(name);
	const writeContent = name === "write" && typeof args.content === "string" ? args.content : undefined;
	const task = /subagent|agent/.test(name) ? typeof args.task === "string" ? args.task : typeof args.prompt === "string" ? args.prompt : undefined : undefined;
	const target = toolTarget(tool);
	const summary = toolCallSummary({ key: 0, block: tool, result });
	// Keep deterministic action titles and distinguish calls with a compact target preview.
	const commandTitle = kind === "command" ? commandRowTitle(name, tool.argsText) : undefined;
	const cwd = CWD_KEYS.map((key) => args[key]).find((value): value is string => typeof value === "string" && !!value.trim());
	const output = result?.text ?? "";
	const diff = result?.diff ?? (name === "edit" && typeof args.oldText === "string" && typeof args.newText === "string" ? args.oldText.split("\n").map((line) => `-${line}`).concat(args.newText.split("\n").map((line) => `+${line}`)).join("\n") : undefined);
	const diffLines = diff?.split("\n") ?? [];
	// Skip unified diff headers so the count matches the result cards.
	const additions = writeContent !== undefined && !diff ? writeContent.split("\n").length : diffLines.filter((line) => /^\+(?!\+\+)/.test(line)).length;
	const removals = diffLines.filter((line) => /^-(?!--)/.test(line)).length;
	const primaryInput = command !== undefined || diff !== undefined || writeContent !== undefined;
	const fileRead = kind === "read";
	const search = kind === "web";
	const searchDetails = useMemo(() => search && result && !result.isError ? parseSearchDetails(output) : undefined, [search, result, output]);
	const searchLabel = searchDetails ? i18n.t("tools:searchResults", { count: searchDetails.results.length }) : undefined;
	const safeArgs = browser && typeof args.text === "string" ? { ...args, text: i18n.t("tools:inputHidden") } : args;
	const input = Object.keys(safeArgs).length ? JSON.stringify(safeArgs, null, 2) : tool.argsText;
	const status = !result ? <span className="tool-state running">{tool.done ? i18n.t("tools:waiting") : i18n.t("tools:preparing")}</span>
		: browser && result.browser ? <span className={`tool-state ${result.isError ? "failed" : ""}`}>{browserOutcomeLabel(result.browser.outcome)}</span>
		: result.isError ? <span className="tool-state failed"><Icon name="alert" size={13} />{i18n.t("tools:failed")}</span>
		: diff !== undefined || writeContent !== undefined ? <span className="tool-diff-count"><span className="tool-diff-added" aria-label={i18n.t("tools:addedLines", { count: additions })}>+{additions.toLocaleString(i18n.language)}</span><span className="tool-diff-removed" aria-label={i18n.t("tools:removedLines", { count: removals })}>-{removals.toLocaleString(i18n.language)}</span></span>
		: undefined;
	return <ProcessDisclosure className={`tool ${result?.isError ? "err" : ""}`} icon={browser ? "monitor" : TOOL_ICONS[kind]} label={searchLabel ? <span className="tool-summary">{searchLabel}</span> : <ToolSummaryLabel actions={summary.actions} label={commandTitle?.title ?? summary.label} plain={!!commandTitle || summary.plain} target={target} targetKind={commandTitle ? "command" : ["read", "write", "delete", "list"].includes(kind) ? "file" : undefined} />} status={status}>
		<div className={`tool-content${searchDetails ? " tool-search-content" : ""}`}>
			{browser && result?.browser && <p className="tool-detail-meta">{browserOutcomeLabel(result.browser.outcome)}{result.browser.durationMs !== undefined ? ` · ${i18n.t("tools:seconds", { seconds: (result.browser.durationMs / 1000).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}` : ""} · {i18n.t("tools:operation", { id: result.browser.requestId })}</p>}
			{browser && result?.images?.map((image, index) => <ImagePreview key={index} src={`data:${image.mimeType};base64,${image.data}`} alt={i18n.t("tools:pageScreenshot")} />)}
			{command !== undefined && <ToolDetailSection title={i18n.t("tools:commandInput")} copy={{ text: command, label: i18n.t("tools:copyCommand") }}>
				{cwd && <p className="tool-detail-meta">{i18n.t("tools:workingDirectory")} · <span className="tool-detail-path">{cwd}</span></p>}
				<ToolDetailText text={`$ ${command}`} />
			</ToolDetailSection>}
			{diff !== undefined && <ToolDetailSection title={!result || result.isError ? i18n.t("tools:proposedChanges") : i18n.t("tools:fileChanges")} copy={command === undefined ? { text: diff, label: i18n.t("tools:copyChanges") } : undefined}><ToolDetailText text={diff} diff /></ToolDetailSection>}
			{writeContent !== undefined && diff === undefined && <ToolDetailSection title={i18n.t("tools:writtenContent")} copy={command === undefined ? { text: writeContent, label: i18n.t("tools:copyWritten") } : undefined}><ToolDetailText text={writeContent} /></ToolDetailSection>}
			{!primaryInput && !fileRead && !search && <ToolDetailSection title={task !== undefined ? i18n.t("tools:delegatedTask") : i18n.t("tools:input")} copy={!result ? { text: task ?? input, label: i18n.t("tools:copyInput") } : undefined}>
				{task !== undefined ? <>{typeof args.agent === "string" && <p className="tool-detail-meta">{i18n.t("tools:agent")} · {args.agent}</p>}<ToolDetailText text={task} /></> : <ToolDetailText text={input || (tool.done ? i18n.t("tools:noInput") : i18n.t("tools:receivingInput"))} />}
			</ToolDetailSection>}
			{searchDetails ? <ToolSearchResults text={output} details={searchDetails} /> : result ? <ToolDetailSection title={result.isError ? i18n.t("tools:error") : fileRead ? i18n.t("tools:fileContent") : i18n.t("tools:output")} copy={!primaryInput ? { text: output, label: fileRead ? i18n.t("tools:copyFile") : i18n.t("tools:copyOutput") } : undefined}>
				{fileRead && !result.isError && (typeof args.offset === "number" || typeof args.limit === "number") && <p className="tool-detail-meta">{[typeof args.offset === "number" ? i18n.t("tools:fromLine", { line: args.offset }) : "", typeof args.limit === "number" ? i18n.t("tools:limitLines", { count: args.limit }) : ""].filter(Boolean).join(" · ")}</p>}
				{kind === "command" && <p className="tool-detail-meta">{i18n.t("tools:exitStatus")} · {result.isError ? i18n.t("tools:failed") : i18n.t("tools:success")}</p>}
				<ToolDetailText text={output || i18n.t("tools:noOutput")} tail={kind === "command"} />
			</ToolDetailSection> : <p className="tool-detail-waiting">{fileRead ? i18n.t("tools:readingFile") : search ? i18n.t("tools:searchingWeb") : i18n.t("tools:waitingTool")}</p>}
		</div>
	</ProcessDisclosure>;
}
