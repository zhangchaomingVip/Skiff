import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCodexSelection, selectConversationHarness, type Conversation } from "../src/chat/workspace";
import { modelFavoriteKey } from "../src/chat/modelPicker";

const draft: Conversation = { id: "chat", projectId: "project", title: "草稿", updatedAt: 1, hasMessages: false, hasDraft: true, sessionFile: "old.jsonl", selectedModel: { provider: "relay", id: "same" } };
test("unsent harness changes retain draft identity and clear incompatible native references", () => {
	const codex = selectConversationHarness(draft, "codex", { engine: "codex", provider: "custom", id: "same" });
	assert.equal(codex.id, draft.id); assert.equal(codex.hasDraft, true);
	assert.equal(codex.sessionFile, undefined); assert.equal(codex.selectedModel, undefined);
	assert.deepEqual(codex.codexSelection, { model: "same" });
	const pi = selectConversationHarness(codex, "pi", { provider: "other-relay", id: "same" });
	assert.equal(pi.codexSelection, undefined); assert.equal(pi.selectedModel?.provider, "other-relay");
	assert.equal(selectConversationHarness(draft, "codex", { engine: "codex", provider: "codex", id: "" }).codexSelection, undefined);
});
test("an established conversation cannot replace its harness or transcript", () => {
	const existing = { ...draft, hasMessages: true };
	assert.equal(selectConversationHarness(existing, "codex"), existing);
});
test("Codex settings ignore malformed fields and favorites keep exact harness identity", () => {
	assert.deepEqual(normalizeCodexSelection({ model: " model ", effort: " high ", provider: "ignored" }), { model: "model", effort: "high" });
	assert.equal(normalizeCodexSelection({ model: 12, effort: [] }), undefined);
	assert.equal(modelFavoriteKey({ provider: "relay", id: "same" }), '["relay","same"]');
	assert.notEqual(modelFavoriteKey({ provider: "relay", id: "same" }), modelFavoriteKey({ engine: "codex", provider: "relay", id: "same" }));
});
