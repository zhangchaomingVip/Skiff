import { matchesMessage } from "./productMessage";
import test from "node:test";
import assert from "node:assert/strict";
import { codexInput } from "../src/chat/codexInput";
import { codexReduce } from "../src/chat/codexState";
import { initialSessionState } from "../src/chat/types";

test("Codex steer captures the active turn without starting a new turn", () => {
	const request = codexInput("thread-a", "调整方向", true, "turn-a", "steer");
	assert.deepEqual(request, { method: "turn/steer", params: { threadId: "thread-a", expectedTurnId: "turn-a", input: [{ type: "text", text: "调整方向" }] } });
	assert.equal(codexInput("thread-a", "下一轮", false).method, "turn/start");
	assert.equal(codexInput("thread-a", "仍在执行", true, "turn-a").method, "turn/steer");
});

test("A stale or unready steer cannot fall back to sending a new turn", () => {
	assert.throws(() => codexInput("thread", "保留草稿", false, undefined, "steer"), matchesMessage(/输入已保留/));
	assert.throws(() => codexInput("thread", "保留草稿", true, undefined, "steer"), matchesMessage(/尚未就绪/));
});

test("Codex selection overrides are sent only when starting the next turn", () => {
	const selection = { model: "wire-model", effort: "high" };
	assert.deepEqual(codexInput("thread", "next", false, undefined, undefined, selection).params, { threadId: "thread", input: [{ type: "text", text: "next" }], model: "wire-model", effort: "high" });
	const steer = codexInput("thread", "current", true, "turn", "steer", selection);
	assert.equal("model" in steer.params, false); assert.equal("effort" in steer.params, false);
	const inherited = codexInput("thread", "default", false, undefined, undefined, { model: "" });
	assert.equal("model" in inherited.params, false); assert.equal("effort" in inherited.params, false);
});

test("Steered messages keep turn timing and approvals, and deduplicate the completed item", () => {
	let state = codexReduce(initialSessionState, { method: "turn/started", params: { turn: { id: "turn" } } }, 10);
	state = { ...state, dialogs: [{ id: "approval", method: "confirm", title: "审批", receivedAt: 11 }] };
	const event = { method: "item/completed", params: { turnId: "turn", item: { id: "steer-user", type: "userMessage", content: [{ type: "text", text: "补充要求" }] } } };
	state = codexReduce(codexReduce(state, event, 20), event, 30);
	assert.equal(state.messages.length, 1); assert.equal(state.activeRun?.startedAt, 10);
	assert.equal(state.activeRun?.turnId, "turn"); assert.equal(state.isStreaming, true);
	assert.equal(state.dialogs?.[0].id, "approval");
});
