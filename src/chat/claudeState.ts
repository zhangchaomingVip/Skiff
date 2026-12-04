import { message as productMessage } from "../i18n/message";
import type { ClaudeEvent } from "../rpc/ClaudeRpc";
import type { ChatMessage, ContentBlock, ModelInfo, SessionState, Usage } from "./types";
import type { ExtensionDialog } from "./interactions";

export interface ClaudeSelection { model?: string; effort?: string }
const object = (value: unknown): Record<string, any> => value && typeof value === "object" ? value as Record<string, any> : {};
const array = (value: unknown): any[] => Array.isArray(value) ? value : [];
const text = (value: unknown): string => typeof value === "string" ? value : "";
const describe = (value: unknown): string => typeof value === "string" ? value : JSON.stringify(value ?? {}, null, 2);
const modelInput = (id: string) => /^(claude-|sonnet$|opus$|haiku$|fable$|default$)/i.test(id) ? ["text", "image"] : ["text"];
const CLAUDE_MODEL_CHOICES = [
	["claude-opus-5-5", "Claude Opus 5.5", "opus"], ["claude-sonnet-5-5", "Claude Sonnet 5.5", "sonnet"],
	["claude-fable-5-2", "Claude Fable 5.2", "fable"], ["claude-haiku-5-5", "Claude Haiku 5.5", "haiku"],
	["claude-fable-5-1", "Claude Fable 5.1", "fable"], ["claude-fable-5", "Claude Fable 5", "fable"],
	["claude-opus-5", "Claude Opus 5", "opus"], ["claude-opus-4-8", "Claude Opus 4.8", "opus"],
	["claude-opus-4-7", "Claude Opus 4.7", "opus"], ["claude-opus-4-6", "Claude Opus 4.6", "opus"],
	["claude-opus-4-5", "Claude Opus 4.5", "opus"], ["claude-sonnet-5", "Claude Sonnet 5", "sonnet"],
	["claude-sonnet-4-6", "Claude Sonnet 4.6", "sonnet"], ["claude-haiku-4-5", "Claude Haiku 4.5", "haiku"],
] as const;
/** Standard (non-1M-beta) context window for every current Claude model family. */
const CLAUDE_CONTEXT_WINDOW = 200_000;

/**
 * modelUsage carries the CLI's own per-model accounting, including the real
 * context window for whatever this turn actually ran on (plan/model-specific
 * auto-upgrades such as Opus's 1M window are not knowable from the model id
 * alone). Prefer the entry for the active model; fall back to the only entry
 * when there is exactly one.
 */
function claudeContextWindow(modelUsage: unknown, modelId?: string): number | undefined {
	const entries = Object.entries(object(modelUsage)).map(([key, value]) => [key, object(value)] as const);
	const matched = (modelId ? entries.find(([key, value]) => key === modelId || value.canonicalModel === modelId) : undefined)?.[1]
		?? (entries.length === 1 ? entries[0][1] : undefined);
	const window = matched?.contextWindow;
	return typeof window === "number" && Number.isFinite(window) && window > 0 ? window : undefined;
}

export function claudeUsage(value: unknown): Usage | undefined {
	const usage = object(value);
	if (typeof usage.input_tokens !== "number") return;
	const input = usage.input_tokens, output = Number(usage.output_tokens) || 0, cacheRead = Number(usage.cache_read_input_tokens) || 0, cacheWrite = Number(usage.cache_creation_input_tokens) || 0;
	return { input, output, cacheRead, cacheWrite, totalTokens: input + output + cacheRead + cacheWrite };
}

function blocks(content: unknown): ContentBlock[] {
	if (typeof content === "string") return [{ kind: "text", text: content }];
	return array(content).flatMap((part): ContentBlock[] => {
		if (part.type === "text") return [{ kind: "text", text: text(part.text) }];
		if (part.type === "thinking") return [{ kind: "thinking", text: text(part.thinking) }];
		if (part.type === "image" && part.source?.type === "base64") return [{ kind: "image", data: text(part.source.data), mimeType: text(part.source.media_type) }];
		if (part.type === "tool_use") return [{ kind: "tool", id: text(part.id), name: text(part.name), argsText: describe(part.input), done: false }];
		if (part.type === "tool_result") return [{ kind: "toolResult", id: text(part.tool_use_id), name: "Claude", text: typeof part.content === "string" ? part.content : array(part.content).map(p => text(p.text) || describe(p)).join("\n"), isError: !!part.is_error }];
		return [];
	});
}

type ParsedClaudeFrame = { message: ChatMessage; blockIndex?: number };

export function claudeMessage(value: unknown): ParsedClaudeFrame | undefined {
	const frame = object(value), message = object(frame.message);
	const parsed = blocks(message.content);
	if (!parsed.length) return;
	const result = parsed.some(block => block.kind === "toolResult");
	const nativeId = message.role === "assistant" ? message.id : frame.uuid;
	if (!nativeId) return;
	const rawIndex = frame.apiBlockIndex;
	const blockIndex = Number.isInteger(rawIndex) && rawIndex >= 0 ? rawIndex as number : undefined;
	return { blockIndex, message: { id: `claude:${nativeId}`, entryId: text(frame.uuid), role: result || message.role === "assistant" ? "assistant" : "user", blocks: parsed, model: text(message.model) || undefined, provider: "claude", usage: claudeUsage(message.usage), timestamp: Date.parse(frame.timestamp) || undefined } };
}

/** The CLI emits one complete assistant frame per content block, all sharing one message id. */
function mergeBlocks(existing: ContentBlock[], incoming: ContentBlock[], blockIndex?: number): ContentBlock[] {
	if (blockIndex !== undefined) {
		const merged = [...existing];
		incoming.forEach((block, offset) => { const at = Math.min(blockIndex + offset, merged.length); merged[at] = block; });
		return merged;
	}
	// SDK history strips apiBlockIndex; frames still arrive in content order.
	const merged = [...existing];
	let cursor = 0;
	for (const block of incoming) {
		const found = merged.findIndex((item, index) => index >= cursor && item.kind === block.kind);
		if (found < 0) merged.push(block);
		else { merged[found] = block; cursor = found + 1; }
	}
	return merged;
}

function put(messages: ChatMessage[], frame: ParsedClaudeFrame): ChatMessage[] {
	const next = [...messages];
	const index = next.findIndex(item => item.id === frame.message.id);
	if (index < 0) next.push(frame.message);
	else {
		const current = next[index];
		next[index] = { ...current, ...frame.message,
			blocks: mergeBlocks(current.blocks, frame.message.blocks, frame.blockIndex),
			streaming: frame.message.streaming ?? undefined,
			usage: frame.message.usage ?? current.usage,
			model: frame.message.model ?? current.model,
			timestamp: frame.message.timestamp ?? current.timestamp,
			entryId: frame.message.entryId ?? current.entryId,
		};
	}
	const results = new Set(next.flatMap(item => item.blocks.filter(block => block.kind === "toolResult").map(block => block.id)));
	return next.map(item => ({ ...item, blocks: item.blocks.map(block => block.kind === "tool" && results.has(block.id) ? { ...block, done: true } : block) }));
}

export function claudeHistory(history: unknown[]): ChatMessage[] {
	return history.reduce<ChatMessage[]>((messages, frame) => { const parsed = claudeMessage(frame); return parsed ? put(messages, parsed) : messages; }, []);
}

export function claudeSnapshot(state: SessionState, value: Record<string, unknown>): SessionState {
	const sdkModels: ModelInfo[] = array(value.models).map(model => ({ engine: "claude", provider: "claude", id: text(model.id), name: text(model.name), input: modelInput(text(model.id)), thinkingLevels: array(model.thinkingLevels).filter(level => typeof level === "string"), reasoning: !!model.thinkingLevels?.length, contextWindow: CLAUDE_CONTEXT_WINDOW }));
	const byId = new Map<string, ModelInfo>(CLAUDE_MODEL_CHOICES.map(([id, name, family]) => {
		const thinkingLevels = sdkModels.find(model => model.id === family)?.thinkingLevels ?? [];
		return [id, { engine: "claude", provider: "claude", id, name, input: modelInput(id), thinkingLevels, reasoning: !!thinkingLevels.length, contextWindow: CLAUDE_CONTEXT_WINDOW }];
	}));
	for (const model of sdkModels) if (model.id !== "default") byId.set(model.id, { ...byId.get(model.id), ...model, name: byId.get(model.id)?.name ?? model.name });
	const models = [...byId.values()];
	const selection = object(value.selection) as ClaudeSelection;
	const modelId = text(value.model) || "default";
	const current = models.find(model => model.id === modelId) ?? { engine: "claude" as const, provider: "claude", id: modelId, name: modelId, input: modelInput(modelId), contextWindow: CLAUDE_CONTEXT_WINDOW };
	const follow: ModelInfo = { ...current, id: "", name: "Claude" };
	return { ...state, claudeSelection: selection, runtimeModel: current, model: selection.model ? current : follow, availableModels: [follow, ...models, ...(!models.some(model => model.id === modelId) && modelId !== "default" ? [current] : [])], thinkingLevel: text(value.effort) || undefined, thinkingLevels: current.thinkingLevels ?? [], modelCatalogError: undefined };
}

export function claudeDialog(value: Record<string, unknown>): ExtensionDialog {
	const input = object(value.input);
	return { id: text(value.id), receivedAt: Date.now(), method: "confirm", title: value.toolName === "AskUserQuestion" ? productMessage("runtimeContent:claudeNeedsMoreInformation") : productMessage("flow:claudePermission", { tool: text(value.toolName) }),
		...(value.toolName === "AskUserQuestion" ? { questions: array(input.questions).map((q, index) => ({ id: String(index), question: text(q.question), options: array(q.options).map(option => text(option.label)) })) } : { message: describe(input) }),
	};
}

export function claudeReduce(state: SessionState, event: ClaudeEvent, now = Date.now()): SessionState {
	const p = event.params;
	if (event.method === "snapshot") return claudeSnapshot(state, p);
	if (event.method === "dialog") return { ...state, dialogs: [...(state.dialogs ?? []).filter(d => d.id !== p.id), claudeDialog(p)] };
	if (event.method === "dialog/closed") return { ...state, dialogs: state.dialogs?.filter(d => d.id !== p.id) };
	if (event.method === "turn/started") {
		const parsed = claudeMessage(p.message);
		const message = parsed?.message;
		return { ...state, messages: parsed ? put(state.messages, parsed) : state.messages, isStreaming: true, activeRun: { startedAt: now, promptId: message?.id, turnId: message ? `turn:${message.id}` : undefined }, lastError: undefined, lastOutcome: undefined };
	}
	if (event.method === "result" || event.method === "disconnected") {
		const result = object(p.message);
		const reason = event.method === "disconnected" || result.is_error ? "error" : "stop";
		const outcome = p.interrupted ? "manual" : reason;
		const error = outcome === "error" ? event.method === "disconnected" ? text(p.message) : productMessage("runtimeContent:claudeExecutionFailedCheckAuthenticationModelOrService") : undefined;
		const messages = state.messages.map(message => ({ ...message, streaming: false, blocks: message.blocks.map(block => block.kind === "tool" ? { ...block, done: true } : block) }));
		const start = messages.findIndex(message => message.id === state.activeRun?.promptId);
		let last = messages.length - 1; while (last > start && messages[last].role !== "assistant") last--;
		// turnCostUsd is this turn's own share of the query()'s cumulative cost
		// (helper.mjs already subtracts the running baseline). It is the CLI's
		// own accounting, in USD, independent of any local per-token price table.
		const turnCostUsd = Number(result.turnCostUsd);
		const hasCost = Number.isFinite(turnCostUsd) && turnCostUsd >= 0;
		if (last > start) messages[last] = { ...messages[last], durationMs: state.activeRun ? now - state.activeRun.startedAt : undefined, stopReason: outcome === "manual" ? "aborted" : reason, errorMessage: error, ...(hasCost && messages[last].usage ? { usage: { ...messages[last].usage!, cost: { total: turnCostUsd } } } : {}) };
		else if (start >= 0) messages[start] = { ...messages[start], turnResult: outcome };
		// Opus on Max/Team/Enterprise can auto-upgrade to a 1M window; the active
		// model id alone never reveals that, so trust the CLI's own accounting.
		const contextWindow = claudeContextWindow(result.modelUsage, state.runtimeModel?.id || state.model?.id);
		return { ...state, messages, activeRun: undefined, isStreaming: false, stopping: false, dialogs: [], lastOutcome: { reason: outcome, turnId: state.activeRun?.turnId }, lastError: error,
			...(contextWindow ? { contextUsage: { tokens: null, estimated: true, ...state.contextUsage, contextWindow, source: "claude" as const, version: (state.contextUsage?.version ?? 0) + 1 } } : {}) };
	}
	if (event.method !== "sdk") return state;
	const frame = object(p.message);
	if (frame.type !== "stream_event") {
		const parsed = claudeMessage(frame); if (!parsed) return state;
		return { ...state, messages: put(state.messages, parsed), ...(parsed.message.usage ? { contextUsage: { ...state.contextUsage, tokens: parsed.message.usage.input + parsed.message.usage.cacheRead + parsed.message.usage.cacheWrite, estimated: false, source: "last-request" as const, version: (state.contextUsage?.version ?? 0) + 1 } } : {}) };
	}
	const delta = object(frame.event);
	if (delta.type === "message_start") {
		const message = object(delta.message);
		return { ...state, messages: put(state.messages, { message: { id: `claude:${message.id}`, role: "assistant", blocks: [], streaming: true, model: text(message.model), provider: "claude" } }) };
	}
	// SDK emits complete subagent messages; only the main stream has partial blocks.
	let index = state.messages.length - 1; while (index >= 0 && !state.messages[index].streaming) index--;
	if (index < 0) return state;
	const message = state.messages[index], content = [...message.blocks];
	const at = Number(delta.index);
	if (delta.type === "content_block_start") content[at] = blocks([delta.content_block])[0] ?? { kind: "text", text: "" };
	if (delta.type === "content_block_delta") {
		const block = content[at], change = object(delta.delta);
		if (block?.kind === "text") content[at] = { ...block, text: block.text + text(change.text) };
		if (block?.kind === "thinking") content[at] = { ...block, text: block.text + text(change.thinking) };
		if (block?.kind === "tool") content[at] = { ...block, argsText: (block.argsText === "{}" ? "" : block.argsText) + text(change.partial_json) };
	}
	const messages = [...state.messages]; messages[index] = { ...message, blocks: content };
	return { ...state, messages };
}
