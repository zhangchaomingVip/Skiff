import test from "node:test";
import assert from "node:assert/strict";
import { claudeHistory, claudeReduce, claudeSnapshot } from "../src/chat/claudeState.ts";
import { summarizeCosts } from "../src/chat/cost.ts";
import { initialSessionState } from "../src/chat/types.ts";

test("Claude complete assistant frames replace streamed blocks without duplicating text or usage", () => {
	let state = claudeReduce(initialSessionState, { method: "sdk", params: { message: { type: "stream_event", event: { type: "message_start", message: { id: "a" } } } } });
	for (const event of [{ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "hello" } }]) state = claudeReduce(state, { method: "sdk", params: { message: { type: "stream_event", event } } });
	const message = { type: "assistant", uuid: "u", message: { id: "a", role: "assistant", content: [{ type: "text", text: "hello" }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 20 } } };
	state = claudeReduce(state, { method: "sdk", params: { message } });
	state = claudeReduce(state, { method: "sdk", params: { message } });
	assert.equal(state.messages.length, 1); assert.equal(state.messages[0].usage?.totalTokens, 35);
	assert.deepEqual(state.messages[0].blocks, [{ kind: "text", text: "hello" }]);
});

test("Claude thinking blocks survive completion and history restoration", () => {
	let state = claudeReduce(initialSessionState, { method: "turn/started", params: { message: { uuid: "prompt", message: { role: "user", content: "question" } } } }, 10);
	for (const event of [
		{ type: "message_start", message: { id: "reply", role: "assistant", content: [] } },
		{ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
		{ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "先检查现有交互。" } },
	]) state = claudeReduce(state, { method: "sdk", params: { message: { type: "stream_event", event } } }, 20);
	state = claudeReduce(state, { method: "result", params: { message: { is_error: false } } }, 30);
	assert.deepEqual(state.messages[1].blocks, [{ kind: "thinking", text: "先检查现有交互。" }]);
	const restored = claudeHistory([{ uuid: "reply-frame", message: { id: "reply", role: "assistant", content: [{ type: "thinking", thinking: "先检查现有交互。" }] } }]);
	assert.deepEqual(restored[0].blocks, [{ kind: "thinking", text: "先检查现有交互。" }]);
});

test("Claude merges per-block assistant frames that share one message id", () => {
	let state = claudeReduce(initialSessionState, { method: "turn/started", params: { message: { uuid: "prompt", message: { role: "user", content: "question" } } } }, 10);
	for (const event of [
		{ type: "message_start", message: { id: "reply" } },
		{ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
		{ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "先想好答案。" } },
		{ type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
		{ type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "答案。" } },
	]) state = claudeReduce(state, { method: "sdk", params: { message: { type: "stream_event", event } } }, 20);
	const frame = (apiBlockIndex: number, content: unknown[]) => ({ apiBlockIndex, uuid: `frame-${apiBlockIndex}`, message: { id: "reply", role: "assistant", content, usage: { input_tokens: 10, output_tokens: 5 } } });
	state = claudeReduce(state, { method: "sdk", params: { message: frame(0, [{ type: "thinking", thinking: "先想好答案。" }]) } }, 30);
	state = claudeReduce(state, { method: "sdk", params: { message: frame(1, [{ type: "text", text: "答案。" }]) } }, 40);
	assert.deepEqual(state.messages[1].blocks, [{ kind: "thinking", text: "先想好答案。" }, { kind: "text", text: "答案。" }]);
	assert.equal(state.messages[1].usage?.totalTokens, 15);
});

test("Claude history merges thinking and text frames with or without apiBlockIndex", () => {
	const frame = (content: unknown[], index?: number) => ({ ...(index === undefined ? {} : { apiBlockIndex: index }), uuid: "frame", message: { id: "reply", role: "assistant", content } });
	const thinking = [{ type: "thinking", thinking: "思考。" }], text = [{ type: "text", text: "回答。" }];
	const expected = [{ kind: "thinking", text: "思考。" }, { kind: "text", text: "回答。" }];
	assert.deepEqual(claudeHistory([frame(thinking), frame(text)])[0].blocks, expected);
	assert.deepEqual(claudeHistory([frame(thinking, 0), frame(text, 1)])[0].blocks, expected);
	assert.deepEqual(claudeHistory([frame(thinking, 0), frame(text, 1), frame(thinking, 0), frame(text, 1)])[0].blocks, expected);
});

test("Claude history keeps tool results on the assistant side and completes matching tools", () => {
	const history = claudeHistory([
		{ uuid: "u", message: { role: "user", content: "hi" } },
		{ uuid: "a", message: { role: "assistant", id: "a", content: [{ type: "tool_use", id: "tool", name: "Write", input: { path: "x" } }] } },
		{ uuid: "r", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "tool", content: "done" }] } },
	]);
	assert.equal(history[2].role, "assistant"); assert.equal(history[1].blocks[0].done, true);
});

test("Claude follow-config choice and explicit custom models retain distinct identity", () => {
	const state = claudeSnapshot(initialSessionState, { models: [{ id: "sonnet", name: "Sonnet", thinkingLevels: ["low", "high"] }], model: "custom-model", selection: {} });
	assert.equal(state.model?.id, ""); assert.equal(state.runtimeModel?.id, "custom-model");
	assert.ok(state.availableModels.some(m => m.id === "custom-model"));
	assert.equal(claudeSnapshot(state, { models: [], model: "custom-model", selection: { model: "custom-model" } }).model?.id, "custom-model");
});

test("Claude picker lists versioned models before a turn and reuses SDK effort levels", () => {
	const state = claudeSnapshot(initialSessionState, { models: [{ id: "opus", name: "Opus", thinkingLevels: ["low", "high", "max"] }], model: "default", selection: {} });
	assert.ok(state.availableModels.some(model => model.id === "claude-opus-4-8" && model.name === "Claude Opus 4.8"));
	assert.ok(state.availableModels.some(model => model.id === "claude-opus-5-5" && model.name === "Claude Opus 5.5"));
	assert.deepEqual(state.availableModels.find(model => model.id === "claude-opus-5-5")?.thinkingLevels, ["low", "high", "max"]);
});

test("Claude result cost attaches to the completed reply and is billed directly in USD", () => {
	let state = claudeReduce(initialSessionState, { method: "turn/started", params: { message: { uuid: "prompt", message: { role: "user", content: "hello" } } } }, 10);
	state = claudeReduce(state, { method: "sdk", params: { message: { type: "assistant", uuid: "assistant-frame", message: { id: "reply", role: "assistant", model: "claude-sonnet-4-6", content: [{ type: "text", text: "hi" }], usage: { input_tokens: 20, output_tokens: 8 } } } } }, 20);
	state = claudeReduce(state, { method: "result", params: { message: { is_error: false, turnCostUsd: 0.00042, total_cost_usd: 0.00042 } } }, 30);
	assert.equal(state.messages[1].usage?.cost?.total, 0.00042);
	assert.equal(summarizeCosts(state.messages, []).totals.USD, 0.00042);
});

test("Claude disconnect settles streaming and pending approvals; manual stop is not an error", () => {
	const state = { ...initialSessionState, isStreaming: true, activeRun: { startedAt: 1 }, dialogs: [{ id: "d", method: "confirm" as const, title: "approve", receivedAt: 1 }] };
	const stopped = claudeReduce(state, { method: "result", params: { interrupted: true, message: { is_error: true } } }, 100);
	assert.equal(stopped.lastOutcome?.reason, "manual"); assert.equal(stopped.lastError, undefined); assert.equal(stopped.dialogs?.length, 0);
	const lost = claudeReduce(state, { method: "disconnected", params: { message: "Disconnected" } });
	assert.equal(lost.isStreaming, false); assert.equal(lost.activeRun, undefined); assert.equal(lost.lastError, "Disconnected");
});

test("stopping before the first assistant frame does not mark a previous reply as interrupted", () => {
	let state = { ...initialSessionState, messages: claudeHistory([{ uuid: "old", message: { id: "old", role: "assistant", content: "done" } }]) };
	state = claudeReduce(state, { method: "turn/started", params: { message: { uuid: "new", message: { role: "user", content: "next" } } } });
	state = claudeReduce(state, { method: "result", params: { interrupted: true, message: { is_error: true } } });
	assert.equal(state.messages[0].stopReason, undefined);
	assert.equal(state.messages[1].turnResult, "manual");
	assert.equal(state.lastOutcome?.turnId, "turn:claude:new");
});
