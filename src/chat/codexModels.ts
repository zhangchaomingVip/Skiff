import { i18n as uiI18n } from "../i18n/core";
import { message as productMessage } from "../i18n/message";
import { CodexRpc, type CodexEvent } from "../rpc/CodexRpc";
import type { ModelInfo, SessionState } from "./types";

type CodexSelection = NonNullable<SessionState["codexSelection"]>;
type CatalogRpc = Pick<CodexRpc, "request">;
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown): string | undefined => typeof value === "string" && value.trim() ? value.trim() : undefined;

export function codexModel(model: unknown, provider: unknown = "codex"): ModelInfo {
	const id = text(model) ?? "";
	return { engine: "codex", provider: text(provider) ?? "codex", id, name: id || uiI18n.t("runtimeContent:codexDefaultModel"), input: ["text"] };
}

/** Catalog entry `id` is not the wire model identifier; Codex expects `model`. */
export function parseCodexModels(value: unknown, provider = "codex"): ModelInfo[] {
	if (!Array.isArray(value)) throw new Error(productMessage("runtimeContent:invalidCodexModelCatalogFormat"));
	const models = new Map<string, ModelInfo>();
	for (const raw of value) {
		const entry = object(raw), id = text(entry.model);
		if (!id || entry.hidden === true || models.has(id)) continue;
		const thinkingLevels = [...new Set((Array.isArray(entry.supportedReasoningEfforts) ? entry.supportedReasoningEfforts : []).flatMap(value => {
			const effort = text(object(value).reasoningEffort);
			return effort ? [effort] : [];
		}))];
		const declaredDefault = text(entry.defaultReasoningEffort);
		models.set(id, { ...codexModel(id, provider), name: text(entry.displayName) ?? id, thinkingLevels, reasoning: thinkingLevels.length > 0, ...(declaredDefault && thinkingLevels.includes(declaredDefault) ? { defaultThinkingLevel: declaredDefault } : {}) });
	}
	return [...models.values()];
}

export function withCodexCurrent(models: ModelInfo[], current?: ModelInfo): ModelInfo[] {
	return current && !models.some(model => model.id === current.id) ? [current, ...models] : models;
}

export async function readCodexCatalog(rpc: CatalogRpc, current?: ModelInfo): Promise<ModelInfo[]> {
	const models = new Map<string, ModelInfo>(), cursors = new Set<string>();
	let cursor: string | undefined;
	do {
		const result = object(await rpc.request("model/list", { includeHidden: false, ...(cursor ? { cursor } : {}) }));
		for (const model of parseCodexModels(result.data, current?.provider)) if (!models.has(model.id)) models.set(model.id, model);
		cursor = text(result.nextCursor);
		if (cursor && cursors.has(cursor)) throw new Error(productMessage("runtimeContent:codexModelCatalogPaginationRepeatedACursorTry"));
		if (cursor) cursors.add(cursor);
	} while (cursor);
	return withCodexCurrent([...models.values()], current);
}

/** Read only the three display fields; the full config may contain credentials. */
export async function readCodexPreview(cwd: string): Promise<{ models: ModelInfo[]; current: ModelInfo; error?: string }> {
	const rpc = new CodexRpc();
	try {
		await rpc.start(cwd);
		const config = object(object(await rpc.request("config/read", { cwd, includeLayers: false })).config);
		let current = codexModel(config.model, text(config.model_provider) ?? "openai");
		const effort = text(config.model_reasoning_effort);
		try {
			const models = await readCodexCatalog(rpc, current);
			current = models.find(model => model.id === current.id) ?? current;
			return { models, current: effort && current.thinkingLevels?.includes(effort) ? { ...current, defaultThinkingLevel: effort } : current };
		} catch (error) {
			return { models: [current], current, error: error instanceof Error ? error.message : String(error) };
		}
	} finally {
		await rpc.stop().catch(() => undefined);
	}
}

/** Restored runtime and unsent user choices have different lifetimes. */
export function codexSelectionState(state: SessionState, models: ModelInfo[], runtime: ModelInfo, selection: CodexSelection | undefined = state.codexSelection, runtimeEffort?: string): SessionState {
	const availableModels = withCodexCurrent(models.map(model => model.provider === runtime.provider ? model : { ...model, provider: runtime.provider }), runtime);
	const selectedId = text(selection?.model) ?? runtime.id;
	const model = availableModels.find(model => model.id === selectedId) ?? codexModel(selectedId, runtime.provider);
	const thinkingLevels = model.thinkingLevels ?? [];
	const selectedEffort = text(selection?.effort);
	const effort = selectedEffort && (model.thinkingLevels === undefined || thinkingLevels.includes(selectedEffort)) ? selectedEffort : text(selection?.model) ? model.defaultThinkingLevel : undefined;
	const sameRuntime = model.id === runtime.id;
	return {
		...state,
		model,
		runtimeModel: availableModels.find(model => model.id === runtime.id) ?? runtime,
		availableModels: withCodexCurrent(availableModels, model),
		thinkingLevels,
		thinkingLevel: effort ?? (sameRuntime ? runtimeEffort : undefined),
		codexSelection: selection ? { ...(text(selection.model) ? { model: selection.model } : {}), ...(effort ? { effort } : {}) } : undefined,
	};
}

export function selectCodexModel(state: SessionState, requested: ModelInfo): SessionState | undefined {
	if (requested.engine !== "codex") return undefined;
	if (!requested.id) return { ...state, model: state.runtimeModel ?? requested, codexSelection: undefined, thinkingLevels: state.runtimeModel?.thinkingLevels ?? [], thinkingLevel: undefined };
	const model = state.availableModels.find(model => model.id === requested.id && model.provider === requested.provider);
	if (!model) return undefined;
	const effort = model.id === state.model?.id && model.thinkingLevels?.includes(state.thinkingLevel ?? "") ? state.thinkingLevel : model.defaultThinkingLevel;
	return { ...state, model, thinkingLevels: model.thinkingLevels ?? [], thinkingLevel: effort, codexSelection: { model: model.id, ...(effort ? { effort } : {}) } };
}

export function selectCodexEffort(state: SessionState, effort: string): SessionState {
	if (!state.model?.thinkingLevels?.includes(effort)) return state;
	return { ...state, thinkingLevel: effort, codexSelection: { ...state.codexSelection, effort } };
}

export function applyCodexModelEvent(state: SessionState, event: CodexEvent): SessionState {
	if (event.method === "thread/settings/updated") {
		const settings = object(event.params.threadSettings);
		if (!text(settings.model)) return state;
		return codexSelectionState(state, state.availableModels, codexModel(settings.model, settings.modelProvider), state.codexSelection, text(settings.effort));
	}
	if (event.method === "model/rerouted" && text(event.params.toModel)) {
		if (state.activeRun?.turnId && event.params.turnId !== state.activeRun.turnId) return state;
		const runtimeModel = state.availableModels.find(model => model.id === event.params.toModel) ?? codexModel(event.params.toModel, state.runtimeModel?.provider);
		return { ...state, runtimeModel, availableModels: withCodexCurrent(state.availableModels, runtimeModel) };
	}
	return state;
}
