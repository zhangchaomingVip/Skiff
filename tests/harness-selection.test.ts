import test from "node:test";
import assert from "node:assert/strict";
import { isHarnessLocked, normalizeCodexSelection, normalizeWorkspace, persistableConversations, selectConversationHarness, updateConversation, type Conversation } from "../src/chat/workspace";
import { modelFavoriteKey } from "../src/chat/modelPicker";

const draft: Conversation = { id: "chat", projectId: "project", title: "草稿", updatedAt: 1, hasMessages: false, hasDraft: true, sessionFile: "old.jsonl", selectedModel: { provider: "relay", id: "same" } };

test("Claude selection clears other engine references and persists native session identity", () => {
	const switched = selectConversationHarness({ ...draft, engine: "codex", codexThreadId: "old-thread" }, "claude");
	assert.equal(switched.engine, "claude"); assert.equal(switched.codexThreadId, undefined); assert.equal(switched.selectedModel, undefined);
	const claude = { ...switched, hasMessages: true, claudeSessionId: "12345678-1234-1234-1234-123456789abc", claudeSelection: { model: "sonnet", effort: "low" } };
	const restored = normalizeWorkspace({ version: 1, projects: [{ id: "project", name: "Project", path: "/tmp/project" }], chats: [claude], activeId: claude.id });
	assert.equal(restored?.chats[0].claudeSessionId, claude.claudeSessionId);
	assert.deepEqual(restored?.chats[0].claudeSelection, claude.claudeSelection);
	assert.equal(selectConversationHarness(claude, "pi").engine, "claude");
});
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
test("harness selection does not require choosing a model first", () => {
	const codex = selectConversationHarness(draft, "codex");
	assert.equal(codex.engine, "codex");
	assert.equal(codex.codexSelection, undefined);
	assert.equal(codex.selectedModel, undefined);
	assert.equal(isHarnessLocked(codex), false);
	assert.equal(selectConversationHarness(codex, "pi").engine, "pi");
});
test("first send permanently locks harness across rewind, reload and metadata updates", () => {
	const sent = updateConversation(draft, { hasMessages: true });
	const rewound = updateConversation(sent, { hasMessages: false, harnessLocked: false, engine: "codex" });
	assert.equal(isHarnessLocked(rewound), true);
	assert.equal(rewound.engine, draft.engine);
	assert.equal(selectConversationHarness(rewound, "codex"), rewound);
	const workspace = normalizeWorkspace(JSON.parse(JSON.stringify({ version: 1, projects: [{ id: "project", name: "Project", path: "/tmp/project" }], chats: [rewound], activeId: rewound.id })))!;
	assert.equal(isHarnessLocked(workspace.chats[0]), true);
	assert.equal(selectConversationHarness(workspace.chats[0], "codex"), workspace.chats[0]);
	assert.equal(persistableConversations([{ ...rewound, hasDraft: false }], "another").length, 1);
	const accepted = updateConversation(draft, { harnessLocked: true });
	assert.equal(isHarnessLocked(updateConversation(accepted, { hasMessages: false })), true);
});
test("legacy conversations migrate their harness lock, malformed lock values do not lock drafts", () => {
	const workspace = normalizeWorkspace({ version: 1, projects: [{ id: "project", name: "Project", path: "/tmp/project" }], chats: [{ ...draft, hasMessages: true }, { ...draft, id: "empty", harnessLocked: "false" }], activeId: draft.id })!;
	assert.equal(workspace.chats[0].harnessLocked, true);
	assert.equal(workspace.chats[1].harnessLocked, undefined);
});
test("Codex settings ignore malformed fields and favorites keep exact harness identity", () => {
	assert.deepEqual(normalizeCodexSelection({ model: " model ", effort: " high ", provider: "ignored" }), { model: "model", effort: "high" });
	assert.equal(normalizeCodexSelection({ model: 12, effort: [] }), undefined);
	assert.equal(modelFavoriteKey({ provider: "relay", id: "same" }), '["relay","same"]');
	assert.notEqual(modelFavoriteKey({ provider: "relay", id: "same" }), modelFavoriteKey({ engine: "codex", provider: "relay", id: "same" }));
});
