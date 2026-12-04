import { message as productMessage } from "../i18n/message";
import type { CodexEvent } from "../rpc/CodexRpc";
import type { ChatMessage, ContentBlock, SessionState } from "./types";
import type { DialogReply, ExtensionDialog } from "./interactions";

export const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const string = (value: unknown) => typeof value === "string" ? value : "";
const describe = (value: unknown) => typeof value === "string" ? value : value == null ? "" : JSON.stringify(value, null, 2);
const identity = (turnId: string, itemId: string) => `codex:${turnId}:${itemId}`;

export function codexMessage(item: Record<string, unknown>, turnId: string, done: boolean): ChatMessage {
	const id = identity(turnId, string(item.id));
	const type = string(item.type);
	let blocks: ContentBlock[];
	if (type === "userMessage") blocks = list(item.content).map(record).filter(part => part.type === "text").map(part => ({ kind: "text", text: string(part.text) }));
	else if (type === "agentMessage" || type === "plan") blocks = [{ kind: "text", text: string(item.text) }];
	else if (type === "reasoning") blocks = [{ kind: "thinking", text: list(item.summary).map(string).join("\n") || list(item.content).map(string).join("\n") }];
	else {
		const name = type === "commandExecution" ? "bash" : type === "fileChange" ? "edit" : string(item.tool) || type || "Codex";
		const args = type === "commandExecution" ? { command: item.command, cwd: item.cwd } : type === "fileChange" ? item.changes : item.arguments ?? item;
		const diff = type === "fileChange" ? list(item.changes).map(record).map(change => `${string(change.path)}\n${string(change.diff)}`).join("\n") : undefined;
		const result = item.aggregatedOutput ?? item.result ?? item.error ?? diff ?? item.contentItems ?? item;
		blocks = [{ kind: "tool", id, name, argsText: describe(args), done }, ...(done ? [{ kind: "toolResult" as const, id, name, text: describe(result), isError: item.status === "failed" || item.status === "declined" || !!item.error || (typeof item.exitCode === "number" && item.exitCode !== 0), ...(diff ? { diff } : {}) }] : [])];
	}
	return { id, entryId: id, role: type === "userMessage" ? "user" : "assistant", blocks, streaming: !done && type !== "userMessage" };
}

export function codexReduce(state: SessionState, event: CodexEvent, now = Date.now()): SessionState {
	const p = event.params;
	const turn = record(p.turn);
	const turnId = string(p.turnId) || string(turn.id);
	if (event.method === "skiff/usageError") return { ...state, notices: [...state.notices.filter(notice => notice.id !== "codex-usage"), { id: "codex-usage", kind: "warning", text: productMessage("runtimeContent:couldNotSaveCodexUsageStatisticsForThis") }] };
	if (event.method === "turn/started") return state.activeRun?.turnId === turnId ? state : { ...state, isStreaming: true, lastError: undefined, lastOutcome: undefined, activeRun: { startedAt: now, turnId }, dialogs: [] };
	if (event.method === "bridge/exit") return { ...state, isStreaming: false, activeRun: undefined, pendingPrompt: undefined, stopping: false, dialogs: [], lastError: productMessage("runtimeContent:codexDisconnectedReconnect"), messages: state.messages.map(message => ({ ...message, streaming: false })) };
	if (event.method === "serverRequest/resolved") return { ...state, dialogs: state.dialogs?.filter(dialog => dialog.id !== JSON.stringify(p.requestId)) };
	if (event.method === "error") return { ...state, lastError: string(record(p.error).message) || productMessage("runtimeContent:codexExecutionFailed") };
	if (event.method === "thread/tokenUsage/updated") {
		const usage = record(p.tokenUsage), last = record(usage.last);
		const tokens = typeof last.totalTokens === "number" ? last.totalTokens : null;
		return { ...state, contextUsage: { tokens, contextWindow: typeof usage.modelContextWindow === "number" ? usage.modelContextWindow : undefined, source: "codex", estimated: false, version: (state.contextUsage?.version ?? 0) + 1 } };
	}
	if (event.method === "turn/completed") {
		if (state.activeRun?.turnId && state.activeRun.turnId !== turnId) return state;
		const reason = turn.status === "interrupted" ? "manual" : turn.status === "failed" ? "error" : "stop";
		const error = string(record(turn.error).message) || (reason === "error" ? productMessage("runtimeContent:codexExecutionFailed") : undefined);
		const messages = state.messages.map(message => ({ ...message, streaming: false }));
		let last = messages.length - 1;
		while (last >= 0 && (messages[last].role !== "assistant" || !messages[last].id.startsWith(`codex:${turnId}:`))) last--;
		if (last >= 0) messages[last] = { ...messages[last], stopReason: reason === "manual" ? "aborted" : reason, errorMessage: error, durationMs: state.activeRun ? now - state.activeRun.startedAt : undefined };
		return { ...state, messages, isStreaming: false, activeRun: undefined, pendingPrompt: undefined, stopping: false, dialogs: [], notices: state.notices.filter(notice => notice.id !== "codex-steer"), lastOutcome: { reason, turnId }, lastError: error };
	}
	if (state.activeRun?.turnId && turnId && state.activeRun.turnId !== turnId) return state;
	if (event.method === "item/commandExecution/outputDelta" && typeof p.itemId === "string") {
		const id = identity(turnId, p.itemId);
		return { ...state, messages: state.messages.map(message => {
			if (message.id !== id || !message.streaming) return message;
			const previous = message.blocks.find(block => block.kind === "toolResult");
			return { ...message, blocks: [...message.blocks.filter(block => block.kind !== "toolResult"), { kind: "toolResult", id, name: "bash", text: (previous?.kind === "toolResult" ? previous.text : "") + string(p.delta), isError: false }] };
		}) };
	}
	if (event.method === "item/started" || event.method === "item/completed") {
		const item = record(p.item);
		if (!item.id || !turnId) return state;
		const message = codexMessage(item, turnId, event.method === "item/completed");
		const index = state.messages.findIndex(previous => previous.id === message.id);
		if (event.method === "item/started" && index >= 0 && !state.messages[index].streaming) return state;
		const messages = [...state.messages];
		if (index < 0) messages.push(message); else messages[index] = message;
		return { ...state, messages, ...(message.role === "user" ? { pendingPrompt: undefined } : {}) };
	}
	const kind = event.method === "item/agentMessage/delta" || event.method === "item/plan/delta" ? "text" : event.method === "item/reasoning/summaryTextDelta" || event.method === "item/reasoning/textDelta" ? "thinking" : undefined;
	if (kind && turnId && typeof p.itemId === "string") {
		const id = identity(turnId, p.itemId), index = state.messages.findIndex(message => message.id === id);
		if (index >= 0 && !state.messages[index].streaming) return state;
		const previous = index < 0 ? { id, entryId: id, role: "assistant" as const, blocks: [], streaming: true } : state.messages[index];
		const text = previous.blocks.filter(block => block.kind === kind).map(block => "text" in block ? block.text : "").join("") + string(p.delta);
		const message: ChatMessage = { ...previous, blocks: [{ kind, text }] };
		const messages = [...state.messages]; if (index < 0) messages.push(message); else messages[index] = message;
		return { ...state, messages };
	}
	return state;
}

export function codexHistory(turns: unknown[]): ChatMessage[] {
	return turns.flatMap(value => {
		const turn = record(value);
		const messages = list(turn.items).map(record).filter(item => typeof item.id === "string").map(item => codexMessage(item, string(turn.id), true));
		let last = messages.length - 1; while (last >= 0 && messages[last].role !== "assistant") last--;
		if (last >= 0) messages[last] = { ...messages[last], stopReason: turn.status === "interrupted" ? "aborted" : turn.status === "failed" ? "error" : "stop", errorMessage: string(record(turn.error).message) || undefined, durationMs: typeof turn.durationMs === "number" ? turn.durationMs : undefined };
		return messages;
	});
}

export function codexDialog(event: CodexEvent): ExtensionDialog | undefined {
	if (event.id === undefined) return;
	const p = event.params;
	const base = { id: JSON.stringify(event.id), receivedAt: Date.now(), message: [p.reason, p.command, p.cwd, p.permissions, p.changes].filter(Boolean).map(describe).join("\n\n") };
	if (event.method === "item/commandExecution/requestApproval" || event.method === "item/fileChange/requestApproval") {
		const available = list(p.availableDecisions);
		const decisions = ["accept", "decline", "cancel"].filter(decision => !available.length || available.includes(decision));
		return { ...base, method: "select", title: event.method.includes("commandExecution") ? productMessage("runtimeContent:codexRequestsCommandExecution") : productMessage("runtimeContent:codexRequestsFileChanges"), options: decisions, optionLabels: { accept: productMessage("details:allowOnce"), decline: productMessage("details:deny"), cancel: productMessage("details:cancelTurn") } };
	}
	if (event.method === "item/permissions/requestApproval") return { ...base, method: "confirm", title: productMessage("runtimeContent:codexRequestsPermissionsThisTurnOnly") };
	if (event.method === "item/tool/requestUserInput") return { ...base, method: "input", title: productMessage("runtimeContent:codexNeedsMoreInformation"), questions: list(p.questions).map(record).map(q => ({ id: string(q.id), question: string(q.question), options: list(q.options).map(record).map(o => string(o.label)), secret: q.isSecret === true })) };
}

export function codexReply(event: CodexEvent, reply: DialogReply): unknown {
	if (event.method === "item/tool/requestUserInput") return { answers: "answers" in reply ? reply.answers : {} };
	if (event.method === "item/permissions/requestApproval") return { permissions: "confirmed" in reply && reply.confirmed ? event.params.permissions : {}, scope: "turn" };
	return { decision: "value" in reply ? reply.value === "accept" ? "accept" : reply.value === "decline" ? "decline" : "cancel" : "cancel" };
}
