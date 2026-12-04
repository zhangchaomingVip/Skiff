import type { ContentBlock } from "./types";
import { commandRunLabel } from "./commandSummary";
import { browserActionLabel } from "../browser/toolDetails";
import { currentLanguage, i18n } from "../i18n/core";
import type { Language } from "../i18n/language";

/** Coarse category used to pick an icon and a human phrase for a tool call. */
export type ToolKind = "read" | "write" | "delete" | "find" | "list" | "command" | "search" | "web" | "other";

type Tool = Extract<ContentBlock, { kind: "tool" }>;
type Result = Extract<ContentBlock, { kind: "toolResult" }>;
export type ToolRunItem = { key: number; block: Tool; result?: Result };

const KIND_BY_NAME: Record<string, ToolKind> = {
	read: "read", view: "read", view_image: "read", cat: "read", open: "read",
	glob: "find", find: "find",
	ls: "list", list: "list", tree: "list",
	write: "write", edit: "write", multi_edit: "write", multiedit: "write", apply_patch: "write", patch: "write", create: "write", move: "write", rename: "write",
	delete: "delete", remove: "delete", delete_file: "delete", remove_file: "delete",
	bash: "command", shell: "command", exec: "command", run: "command", command: "command", terminal: "command", powershell: "command", cmd: "command",
	grep: "search", search: "search", rg: "search", fetch: "search", web_fetch: "search",
	web_search: "web",
};

/** Tools that keep the generic "other" layout (input + output) but deserve a real phrase. */
const LABELS_BY_NAME = { read_url: "readUrl", browser: "browser" } as const;
const specialLabel = (name: string, language: Language) => {
	const key = LABELS_BY_NAME[name.toLowerCase() as keyof typeof LABELS_BY_NAME];
	return key ? i18n.getFixedT(language, "tools")(key) : undefined;
};

export function toolKind(name: string): ToolKind {
	return KIND_BY_NAME[name.toLowerCase()] ?? "other";
}

/** Label for a single call, falling back to the raw tool name for unknown tools. */
export function toolKindLabel(name: string, language = currentLanguage()): string {
	const label = specialLabel(name, language);
	if (label) return label;
	const kind = toolKind(name);
	return kind === "other" ? name : i18n.getFixedT(language, "tools")(kind);
}

/** Best-effort target shown next to a call: the shell command or the touched path. */
export function toolTarget(tool: Tool): string | undefined {
	let args: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(tool.argsText);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
		args = parsed as Record<string, unknown>;
	} catch {
		return undefined;
	}
	const kind = toolKind(tool.name);
	if (tool.name.toLowerCase() === "browser") {
		const value = args.action === "open" ? args.url : args.selector ?? args.direction;
		return typeof value === "string" ? value : undefined;
	}
	const keys = kind === "find" || kind === "search" || kind === "web" ? ["pattern", "query", "url", "path", "file", "filePath", "file_path"] : ["command", "path", "file", "filePath", "file_path", "pattern", "query", "url"];
	for (const key of keys) {
		const value = args[key];
		if (typeof value === "string" && value.trim()) return value.trim();
	}
	return undefined;
}

export interface ToolRunSummary {
	/** Dominant category of the whole run. */
	kind: ToolKind;
	/** Tool names followed by actions with explicit units, separated by punctuation. */
	label: string;
	running: boolean;
	error: boolean;
	steps: number;
	/** Plain transcript title that ToolSummaryLabel must not re-parse into verb/count spans. */
	plain?: boolean;
	actions?: ToolActionSummary[];
}

export interface ToolActionSummary {
	kind: ToolKind | "mixed";
	count: number;
	failures: number;
	settled: boolean;
	toolName?: string;
}

/** Counts describe calls and outcomes, independently of any display language. */
export function toolActions(items: ToolRunItem[], settled = false): ToolActionSummary[] {
	const kinds = [...new Set(items.map((item) => toolKind(item.block.name)))];
	return (kinds.length > 2 ? ["mixed" as const] : kinds).map((kind) => {
		const calls = kind === "mixed" ? items : items.filter((item) => toolKind(item.block.name) === kind);
		const names = new Set(calls.map((item) => item.block.name));
		return { kind, count: calls.length, failures: calls.filter((item) => item.result?.isError).length, settled, ...(kind === "other" && names.size === 1 ? { toolName: calls[0].block.name } : {}) };
	});
}

export function toolActionLabel(action: ToolActionSummary, language = currentLanguage(), includeFailures = true): string {
	const t = i18n.getFixedT(language, "tools");
	const label = action.toolName ? t("named", { name: specialLabel(action.toolName, language) ?? action.toolName, count: action.count }) : t(`${action.kind}${action.settled ? "Done" : "Running"}`, { count: action.count });
	return label + (includeFailures && action.failures ? t("failures", { count: action.failures }) : "");
}

/** Totals count calls, never unique files or successful outcomes. */
export function toolActionSummaries(items: ToolRunItem[], settled = false, language = currentLanguage()): string[] {
	return toolActions(items, settled).map((action) => toolActionLabel(action, language));
}

/** Compact Codex-style summary of a (possibly mixed) run of consecutive tool calls. */
export function toolRunSummary(items: ToolRunItem[]): ToolRunSummary {
	const t = i18n.getFixedT(currentLanguage(), "tools");
	const running = items.some((item) => !item.result);
	const error = items.some((item) => item.result?.isError);
	// A run of parseable shell calls shares one deterministic action title.
	if (items.every((item) => toolKind(item.block.name) === "command")) {
		const action = commandRunLabel(items);
		if (action) return { kind: "command", label: items.length > 1 ? `${action} · ${t("commands", { count: items.length })}` : action, running, error, steps: items.length, plain: true };
	}
	const kinds: ToolKind[] = [];
	for (const item of items) {
		const kind = toolKind(item.block.name);
		if (!kinds.includes(kind)) kinds.push(kind);
	}
	const kind = kinds.length === 1 ? kinds[0] : "other";
	return {
		kind,
		label: `${[...new Set(items.map((item) => item.block.name))].join(" + ") || t("tools")} · ${toolActionSummaries(items, !running).join(currentLanguage() === "en" ? "; " : "；") || t("otherDone", { count: 0 })}`,
		actions: toolActions(items, !running),
		running,
		error,
		steps: items.length,
	};
}

/** Expanded details retain the specific action and target of each underlying tool. */
export function toolCallSummary(item: ToolRunItem): ToolRunSummary {
	const kind = toolKind(item.block.name);
	if (item.block.name.toLowerCase() === "browser") {
		let action = item.result?.browser?.operation;
		try { action ??= JSON.parse(item.block.argsText).action; } catch { /* Streaming. */ }
		return { kind, label: browserActionLabel(action ?? ""), running: !item.result, error: !!item.result?.isError, steps: 1, plain: true };
	}
	const actions = toolActions([item], !!item.result);
	return { kind, label: `${item.block.name} · ${toolActionLabel(actions[0])}`, actions, running: !item.result, error: !!item.result?.isError, steps: 1 };
}

/** Human-readable description used for the summary tooltip. */
export function toolRunTitle(items: ToolRunItem[]): string {
	return items.map((item) => [item.block.name, toolTarget(item.block)].filter(Boolean).join(" ")).join("\n");
}
