import { matchesMessage } from "./productMessage";
import test from "node:test";
import assert from "node:assert/strict";
import { CodexRpc } from "../src/rpc/CodexRpc";
import { modelFavoriteKey } from "../src/chat/modelPicker";
import { applyCodexModelEvent, codexModel, codexSelectionState, parseCodexModels, readCodexCatalog, readCodexPreview, selectCodexEffort, selectCodexModel } from "../src/chat/codexModels";
import { initialSessionState } from "../src/chat/types";

const catalogEntry = (model: string, fields = {}) => ({ id: `catalog-${model}`, model, displayName: `Display ${model}`, supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "high" }], defaultReasoningEffort: "high", ...fields });

test("Codex catalog uses wire model identities, deduplicates pages and preserves a custom current model", async () => {
	const calls: Record<string, unknown>[] = [];
	const rpc = { async request(_method: string, params: Record<string, unknown>) {
		calls.push(params);
		return params.cursor ? { data: [catalogEntry("one"), catalogEntry("two", { supportedReasoningEfforts: [] })], nextCursor: null } : { data: [catalogEntry("one"), catalogEntry("hidden", { hidden: true }), { id: "not-a-model" }], nextCursor: "next" };
	} } as Pick<CodexRpc, "request">;
	const models = await readCodexCatalog(rpc, codexModel("custom", "private"));
	assert.deepEqual(models.map(model => model.id), ["custom", "one", "two"]);
	assert.ok(models.every(model => model.engine === "codex" && model.provider === "private"));
	assert.equal(models[1].name, "Display one");
	assert.deepEqual(models[1].thinkingLevels, ["low", "high"]);
	assert.equal(models[1].defaultThinkingLevel, "high");
	assert.deepEqual(models[2].thinkingLevels, []);
	assert.equal(models[2].defaultThinkingLevel, undefined);
	assert.equal(models[0].thinkingLevels, undefined);
	assert.deepEqual(calls, [{ includeHidden: false }, { includeHidden: false, cursor: "next" }]);
});

test("Codex rejects broken catalog pagination and never invents reasoning levels", async () => {
	const repeated = { request: async () => ({ data: [], nextCursor: "same" }) } as Pick<CodexRpc, "request">;
	await assert.rejects(readCodexCatalog(repeated), matchesMessage(/游标重复/));
	assert.throws(() => parseCodexModels({ data: [] }), matchesMessage(/格式无效/));
	const model = parseCodexModels([catalogEntry("custom", { supportedReasoningEfforts: [{ reasoningEffort: "future-effort" }], defaultReasoningEffort: "medium" })])[0];
	assert.deepEqual(model.thinkingLevels, ["future-effort"]);
	assert.equal(model.defaultThinkingLevel, undefined);
});

test("Codex restores an unsent selection separately from runtime and keeps choices out of running turns", () => {
	const models = parseCodexModels([catalogEntry("current"), catalogEntry("next", { supportedReasoningEfforts: [{ reasoningEffort: "minimal" }], defaultReasoningEffort: "minimal" })], "openai");
	const state = codexSelectionState(initialSessionState, models, codexModel("current", "openai"), { model: "next", effort: "minimal" }, "high");
	assert.equal(state.model?.id, "next"); assert.equal(state.runtimeModel?.id, "current");
	assert.equal(state.thinkingLevel, "minimal");
	const selected = selectCodexModel({ ...state, isStreaming: true }, models[0])!;
	assert.equal(selected.runtimeModel, state.runtimeModel);
	assert.equal(selected.isStreaming, true);
	assert.deepEqual(selected.codexSelection, { model: "current", effort: "high" });
	assert.equal(selectCodexEffort(selected, "minimal"), selected);
	assert.deepEqual(selectCodexEffort(selected, "low").codexSelection, { model: "current", effort: "low" });
	assert.equal(selectCodexModel(selected, { ...models[0], engine: "pi" }), undefined);
	assert.equal(selectCodexModel(selected, codexModel("unlisted")), undefined);
});

test("Codex keeps saved choices while loading the catalog and drops only advertised unsupported efforts", () => {
	const restored = codexSelectionState(initialSessionState, [], codexModel("actual"), { model: "pending", effort: "high" }, "low");
	assert.deepEqual(restored.codexSelection, { model: "pending", effort: "high" });
	assert.deepEqual(restored.thinkingLevels, []);
	const models = parseCodexModels([catalogEntry("pending", { supportedReasoningEfforts: [{ reasoningEffort: "low" }], defaultReasoningEffort: "low" })]);
	const loaded = codexSelectionState(restored, models, restored.runtimeModel!);
	assert.deepEqual(loaded.codexSelection, { model: "pending", effort: "low" });
	assert.equal(loaded.thinkingLevel, "low");
});

test("Codex keeps CLI reasoning settings until the user explicitly selects a model", () => {
	const models = parseCodexModels([catalogEntry("actual")]);
	const inherited = codexSelectionState(initialSessionState, models, codexModel("actual"), undefined, "low");
	assert.equal(inherited.thinkingLevel, "low"); assert.equal(inherited.codexSelection, undefined);
	const unknown = codexSelectionState(initialSessionState, models, codexModel("actual"));
	assert.equal(unknown.thinkingLevel, undefined); assert.equal(unknown.codexSelection, undefined);
	const selected = selectCodexModel(unknown, models[0])!;
	assert.equal(selected.thinkingLevel, "high"); assert.deepEqual(selected.codexSelection, { model: "actual", effort: "high" });
});

test("Codex actual settings and reroutes do not replace the next-turn user selection", () => {
	const models = parseCodexModels([catalogEntry("old"), catalogEntry("next"), catalogEntry("fallback")]);
	let state = codexSelectionState(initialSessionState, models, codexModel("old"), { model: "next", effort: "high" }, "low");
	state = applyCodexModelEvent(state, { method: "thread/settings/updated", params: { threadSettings: { model: "old", modelProvider: "codex", effort: "low" } } });
	assert.equal(state.model?.id, "next"); assert.equal(state.runtimeModel?.id, "old");
	state = { ...state, activeRun: { turnId: "live", startedAt: 1 } };
	assert.equal(applyCodexModelEvent(state, { method: "model/rerouted", params: { turnId: "stale", toModel: "fallback" } }), state);
	state = applyCodexModelEvent(state, { method: "model/rerouted", params: { turnId: "live", toModel: "fallback" } });
	assert.equal(state.model?.id, "next"); assert.equal(state.runtimeModel?.id, "fallback");
	assert.deepEqual(state.codexSelection, { model: "next", effort: "high" });
});

test("Codex preview reads scoped config without starting a thread and closes on catalog failure", async t => {
	const calls: string[] = [];
	t.mock.method(CodexRpc.prototype, "start", async (cwd: string, chatId?: string) => { assert.equal(cwd, "D:/project"); assert.equal(chatId, undefined); calls.push("start"); });
	t.mock.method(CodexRpc.prototype, "stop", async () => { calls.push("stop"); });
	t.mock.method(CodexRpc.prototype, "request", async (method: string, params: Record<string, unknown>) => {
		calls.push(method);
		if (method === "config/read") { assert.deepEqual(params, { cwd: "D:/project", includeLayers: false }); return { config: { model: "custom", model_provider: "private", model_reasoning_effort: "high", ignored_secret: "not-forwarded" } }; }
		throw new Error("catalog unavailable");
	});
	const preview = await readCodexPreview("D:/project");
	assert.deepEqual(calls, ["start", "config/read", "model/list", "stop"]);
	assert.equal(preview.current.id, "custom"); assert.equal(preview.current.provider, "private");
	assert.equal(preview.error, "catalog unavailable"); assert.equal(preview.models.length, 1);
	assert.ok(!JSON.stringify(preview).includes("not-forwarded"));
});

test("Codex preview uses the CLI default provider so favorites survive starting a conversation", async t => {
	t.mock.method(CodexRpc.prototype, "start", async () => {});
	t.mock.method(CodexRpc.prototype, "stop", async () => {});
	t.mock.method(CodexRpc.prototype, "request", async (method: string) => method === "config/read" ? { config: { model: "real", model_provider: null } } : { data: [catalogEntry("real")], nextCursor: null });
	const preview = await readCodexPreview("D:/project");
	assert.equal(preview.current.provider, "openai");
	assert.equal(modelFavoriteKey(preview.current), modelFavoriteKey(codexModel("real", "openai")));
});

test("Codex preview with no configured model keeps an empty inheritance sentinel and always closes", async t => {
	let stopped = 0;
	t.mock.method(CodexRpc.prototype, "start", async () => {});
	t.mock.method(CodexRpc.prototype, "stop", async () => { stopped++; });
	t.mock.method(CodexRpc.prototype, "request", async (method: string) => method === "config/read" ? { config: { model: null, model_provider: "openai" } } : { data: [catalogEntry("real")], nextCursor: null });
	const preview = await readCodexPreview("D:/project");
	assert.equal(preview.current.id, ""); assert.equal(preview.current.name, "Codex 默认模型");
	assert.equal(stopped, 1);
	t.mock.method(CodexRpc.prototype, "request", async () => { throw new Error("config failed"); });
	await assert.rejects(readCodexPreview("D:/project"), matchesMessage(/config failed/));
	assert.equal(stopped, 2);
});
