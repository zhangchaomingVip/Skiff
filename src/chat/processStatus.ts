import { i18n as uiI18n } from "../i18n/core";
import { formatElapsedSeconds } from "./usage";
import { toolKind } from "./toolRuns";
import { processCountLabel, type TurnProcessGroup } from "./turnProcess";
import type { ContentBlock } from "./types";

type Tool = Extract<ContentBlock, { kind: "tool" }>;

/** Summary targets are an allowlist. Never put raw commands, prompts or queries in a status or tooltip. */
function safeName(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const name = value.trim();
	if (!name || name.length > 80 || /[\r\n=?:@]|token|password|passwd|secret|credential|authorization|bearer|api[-_]?key|sk-[\w-]+|[\w-]{24,}/i.test(name)) return undefined;
	return /^[\p{L}\p{N}_. /\\-]+$/u.test(name) ? name : undefined;
}

/** Host part of an http(s) URL, safe to render in a status line. */
function safeHost(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	try {
		const url = new URL(value);
		return url.protocol === "http:" || url.protocol === "https:" ? safeName(url.hostname) : undefined;
	} catch {
		return undefined;
	}
}

export function toolActivityLabel(tool: Tool): string {
	let args: Record<string, unknown> = {};
	try {
		const parsed: unknown = JSON.parse(tool.argsText);
		if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
	} catch { /* Incomplete arguments still have a useful action label. */ }
	if (/^(subagent|sub_agent|spawn_agent|delegate|agent)$/i.test(tool.name)) {
		const name = safeName(args.agent ?? args.name ?? args.task_name);
		return uiI18n.t("flow:subagent", { name: name ? ` ${name}` : "" });
	}
	if (/^read_url$/i.test(tool.name)) {
		const host = safeHost(args.url);
		return uiI18n.t("flow:readWeb", { host: host ? ` ${host}` : "" });
	}
	const kind = toolKind(tool.name);
	if (kind === "command") {
		// Only known executable/subcommand words may escape the command. Flags and values never do.
		const words = typeof args.command === "string" ? args.command.trim().split(/\s+/) : [];
		const executable = /^(npm|npx|node|pnpm|yarn|bun|cargo|rustc|python3?|pytest|git|rg|ls|pwd|tsc|vite)$/i.test(words[0] ?? "") ? words[0] : undefined;
		const subcommand = /^(test|build|check|run|install|ci|status|diff|log|show|fetch)$/i.test(words[1] ?? "") ? words[1] : undefined;
		return uiI18n.t("flow:runCommand", { command: executable ? `${uiI18n.resolvedLanguage === "en" ? "" : " "}${executable}${subcommand ? ` ${subcommand}` : ""}` : uiI18n.t("flow:command") });
	}
	if (kind === "read" || kind === "write" || kind === "delete" || kind === "list") {
		const path = args.path ?? args.file ?? args.filePath ?? args.file_path;
		const name = typeof path === "string" ? safeName(path.split(/[/\\]/).pop()) : undefined;
		const action = kind === "read" ? "readFile" : kind === "write" ? "writeFile" : kind === "delete" ? "deleteFile" : "listFiles";
		return uiI18n.t(`flow:${action}`, { name: name ? ` ${name}` : uiI18n.t(kind === "list" ? "flow:directory" : "flow:file") });
	}
	return kind === "web" ? uiI18n.t("flow:webSearch") : kind === "find" ? uiI18n.t("flow:findFiles") : kind === "search" ? uiI18n.t("flow:searchContent") : uiI18n.t("flow:callTool");
}

export function processActivity(group: TurnProcessGroup) {
	const entries = group.entries;
	const pending = entries.filter((entry) => entry.block.kind === "tool" && !entry.result);
	let action: string = uiI18n.t("flow:thinking");
	let thinking = true;
	let actionKey = `${group.id}:waiting`;
	if (pending.length) {
		thinking = false;
		const current = pending[pending.length - 1];
		// Calls issued together in one assistant message form a batch. Keep its denominator
		// stable as out-of-order results arrive, including the final single running call.
		const batch = entries.filter((entry) => entry.messageId === current.messageId && entry.block.kind === "tool");
		if (batch.length > 1) {
			action = uiI18n.t("flow:parallelTools", { count: batch.length, done: batch.filter((entry) => entry.result).length });
			actionKey = `${current.messageId}:parallel`;
		} else if (current.block.kind === "tool") {
			action = toolActivityLabel(current.block);
			actionKey = `${current.messageId}:${current.key}:tool`;
		}
	} else {
		const latest = entries[entries.length - 1];
		if (latest?.block.kind === "thinking") {
			action = uiI18n.t("flow:thinking");
			actionKey = `${latest.messageId}:${latest.key}:thinking`;
		}
	}
	return {
		thinking,
		actionKey,
		label: action,
		// Kept only in memory for progress detection; never rendered or logged.
		progress: JSON.stringify(entries.map(({ messageId, key, block, result }) => [messageId, key, block, result])),
	};
}

export const PROCESS_STALL_MS = 10_000;
export type ProcessClock = { actionKey: string; progress: string; startedAt: number; lastProgressAt: number };

export function advanceProcessClock(previous: ProcessClock | undefined, activity: ReturnType<typeof processActivity>, now: number): ProcessClock {
	if (!previous || previous.actionKey !== activity.actionKey) return { actionKey: activity.actionKey, progress: activity.progress, startedAt: now, lastProgressAt: now };
	return previous.progress === activity.progress ? previous : { ...previous, progress: activity.progress, lastProgressAt: now };
}

export function processElapsedLabel(clock: ProcessClock | undefined, now: number): string {
	if (!clock || now - clock.lastProgressAt < PROCESS_STALL_MS) return "";
	const seconds = Math.max(0, Math.floor((now - clock.startedAt) / 1000));
	return uiI18n.t("flow:processElapsed", { duration: formatElapsedSeconds(seconds) });
}

export function processStatus(group: TurnProcessGroup, running: boolean, outcome?: string) {
	const active = running && !group.closed;
	const failed = !running && outcome === "error";
	// Later content has already frozen this row. Only the terminal open segment
	// receives the turn's final failure state.
	const error = failed && !!group.terminal && !group.advanced;
	const activity = active ? processActivity(group) : undefined;
	const latest = group.entries[group.entries.length - 1];
	let label = activity?.thinking && latest?.block.kind !== "thinking" && group.entries.length ? processCountLabel(group, false, true, true) : activity?.label ?? processCountLabel(group, false, true, true);
	const outcomes: string[] = [];
	if (group.error) outcomes.push(uiI18n.t("flow:callsFailed"));
	if (!active && group.pending) outcomes.push(running ? uiI18n.t("flow:waitingResults") : uiI18n.t("flow:noToolResults"));
	if (error) outcomes.push(uiI18n.t("flow:modelFailed"));
	if (!running && !group.advanced && group.placement === "head") {
		if (outcome === "manual" || outcome === "aborted") outcomes.push(uiI18n.t("runtimeContent:stopped"));
		else if (outcome === "length") outcomes.push(uiI18n.t("runtimeContent:outputLengthLimitReached"));
	}
	label = [label, ...outcomes].filter(Boolean).join(" · ");
	return { active, error: error || group.error, label, detailLabel: label, visible: !!label, complete: !active && !error && !group.error && !group.pending && outcome !== "manual" && outcome !== "aborted" };
}
