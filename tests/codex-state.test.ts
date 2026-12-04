import test from "node:test";
import assert from "node:assert/strict";
import { codexDialog, codexHistory, codexReduce, codexReply } from "../src/chat/codexState";
import { initialSessionState } from "../src/chat/types";
import { historyReference, HistorySearch } from "../src/chat/historySearch";

test("Codex streams item identity, replaces final text and rejects late deltas", () => {
	let state = codexReduce(initialSessionState, { method: "turn/started", params: { turn: { id: "a" } } }, 100);
	state = codexReduce(state, { method: "item/agentMessage/delta", params: { turnId: "a", itemId: "i", delta: "hello" } });
	state = codexReduce(state, { method: "item/completed", params: { turnId: "a", item: { id: "i", type: "agentMessage", text: "hello world" } } });
	state = codexReduce(state, { method: "item/agentMessage/delta", params: { turnId: "a", itemId: "i", delta: "duplicate" } });
	assert.equal(state.messages.length, 1);
	assert.deepEqual(state.messages[0].blocks, [{ kind: "text", text: "hello world" }]);
	assert.equal(codexReduce(state, { method: "turn/completed", params: { turn: { id: "old", status: "completed" } } }), state);
	state = codexReduce(state, { method: "turn/completed", params: { turn: { id: "a", status: "interrupted" } } }, 250);
	assert.equal(state.lastOutcome?.reason, "manual"); assert.equal(state.messages[0].durationMs, 150);
});

test("Codex tools retain failure, diff and unknown item details", () => {
	const messages = codexHistory([{ id: "turn", items: [{ id: "f", type: "fileChange", status: "failed", changes: [{ path: "a.ts", diff: "+test" }] }, { id: "new", type: "futureTool", value: 1 }] }]);
	assert.equal(messages[0].blocks[1].kind, "toolResult");
	assert.ok("isError" in messages[0].blocks[1] && messages[0].blocks[1].isError);
	assert.ok(JSON.stringify(messages).includes("+test")); assert.ok(JSON.stringify(messages).includes("futureTool"));
});

test("Codex approval replies preserve numeric ids, deny unselected permissions and collect all questions", () => {
	const event = { id: 7, method: "item/commandExecution/requestApproval", params: { availableDecisions: ["decline", "cancel"] } };
	assert.deepEqual(codexDialog(event)?.options, ["decline", "cancel"]);
	assert.equal(codexDialog(event)?.id, "7");
	assert.deepEqual(codexReply(event, { cancelled: true }), { decision: "cancel" });
	assert.deepEqual(codexReply({ ...event, method: "item/permissions/requestApproval" }, { confirmed: false }), { permissions: {}, scope: "turn" });
	const answers = { first: { answers: ["one"] }, second: { answers: ["two"] } };
	assert.deepEqual(codexReply({ ...event, method: "item/tool/requestUserInput" }, { answers }), { answers });
});

test("Codex context uses latest usage, never cumulative total", () => {
	const state = codexReduce(initialSessionState, { method: "thread/tokenUsage/updated", params: { tokenUsage: { total: { totalTokens: 9999 }, last: { totalTokens: 52 }, modelContextWindow: 128000 } } });
	assert.equal(state.contextUsage?.tokens, 52); assert.equal(state.contextUsage?.source, "codex");
});

test("history search loads Codex thread references without a pi session file", async () => {
	const chat = { id: "c", projectId: "p", title: "test", engine: "codex" as const, codexThreadId: "thread", updatedAt: 1, hasMessages: true };
	assert.equal(historyReference(chat), "thread");
	let loaded = false;
	const search = new HistorySearch(async () => { loaded = true; return { version: "v", messages: [{ role: "user", text: "needle" }] }; });
	await search.search([chat], "needle", new Map(), result => { if (!result.loading) assert.equal(result.matches[0].location.sessionFile, "thread"); });
	assert.equal(loaded, true);
});
