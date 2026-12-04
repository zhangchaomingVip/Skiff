import assert from "node:assert/strict";
import test from "node:test";
import { i18n } from "../src/i18n/core.ts";
import { toolActions, toolActionLabel, toolRunSummary, toolCallSummary, type ToolRunItem } from "../src/chat/toolRuns.ts";
import { conversationLabel, deriveTitleMetadata, calendarGroup } from "../src/chat/conversationDisplay.ts";
import { updateConversation, type Conversation } from "../src/chat/workspace.ts";
import { formatElapsedSeconds } from "../src/chat/usage.ts";
import { addDesignCanvas, designCanvasLabel, emptyCanvasState, readDesignCanvases, renameDesignCanvas } from "../src/workbench/designCanvases.ts";
import { buildTitlePrompt } from "../src/chat/titleGeneration.ts";
import type { ChatMessage } from "../src/chat/types.ts";

const call = (key: number, name: string, error?: boolean): ToolRunItem => ({ key, block: { kind: "tool", id: String(key), name, argsText: "{}", done: true }, ...(error === undefined ? {} : { result: { kind: "toolResult" as const, name, text: "original 原文", isError: error } }) });

test("tool summaries preserve structured counts and failure semantics in both languages", () => {
	const items = [call(0, "read", false), call(1, "read", true), call(2, "bash"), call(3, "search", false)];
	const before = JSON.stringify(items);
	const actions = toolActions(items);
	assert.deepEqual(actions, [{ kind: "mixed", count: 4, failures: 1, settled: false }]);
	assert.equal(toolActionLabel(actions[0], "en"), "Making 4 tool calls (1 failed)");
	assert.equal(toolActionLabel(actions[0], "zh-CN"), "调用 4 次工具（1 失败）");
	assert.equal(toolActionLabel(toolActions([call(0, "read", false)], true)[0], "en"), "Read 1 file");
	assert.equal(toolActionLabel(toolActions([call(0, "read", false), call(1, "read", false)], true)[0], "en"), "Read 2 files");
	assert.equal(toolActionLabel(toolActions([call(0, "custom · 工具；失败", true)], true)[0], "en"), "custom · 工具；失败 · 1 call (1 failed)");
	assert.equal(JSON.stringify(items), before);
});

test("tool labels repaint without changing outcomes or protocol names", async () => {
	const item = call(0, "browser", true);
	item.block.argsText = '{"action":"click"}';
	try {
		await i18n.changeLanguage("en");
		assert.equal(toolCallSummary(item).label, "Click element");
		assert.equal(toolCallSummary(item).error, true);
		assert.equal(toolRunSummary([call(0, "read")]).running, true);
		await i18n.changeLanguage("zh-CN");
		assert.equal(toolCallSummary(item).label, "点击元素");
		assert.equal(item.block.name, "browser");
	} finally { await i18n.changeLanguage("zh-CN"); }
});

test("only confirmed defaults translate; historical, derived and user titles remain verbatim", () => {
	const chat: Conversation = { id: "chat", projectId: "p", title: "新对话", updatedAt: 1, hasMessages: false };
	assert.equal(conversationLabel(chat, "en"), "New chat");
	for (const patch of [{ customTitle: true }, { titleSource: "user" as const }, { titleSource: "derived" as const }, { hasMessages: true }, { sessionFile: "session.jsonl" }]) assert.equal(conversationLabel({ ...chat, ...patch }, "en"), "新对话");
	assert.equal(conversationLabel({ ...chat, title: "图片对话", titleSource: "image", hasMessages: true }, "en"), "Image chat");
	const renamed = updateConversation({ ...chat, titleSource: "default" }, { title: "新对话", titleSource: "user", customTitle: true });
	assert.equal(conversationLabel(renamed, "en"), "新对话");
	assert.equal(chat.title, "新对话");
	const message = { id: "m", role: "user", blocks: [{ kind: "text", text: "新对话" }] } as ChatMessage;
	assert.deepEqual(deriveTitleMetadata([message]), { title: "新对话", titleSource: "derived" });
});

test("design names retain their source through persistence and explicit renaming", () => {
	const state = addDesignCanvas(emptyCanvasState, "", "canvas");
	const restored = readDesignCanvases({ getItem: () => JSON.stringify(state) });
	assert.equal(designCanvasLabel(restored.canvases[0], "en"), "New chat");
	const renamed = renameDesignCanvas(restored, "canvas", "新对话");
	assert.equal(designCanvasLabel(renamed.canvases[0], "en"), "新对话");
	const legacy = readDesignCanvases({ getItem: () => JSON.stringify({ ...state, canvases: [{ ...state.canvases[0], nameSource: undefined }] }) });
	assert.equal(designCanvasLabel(legacy.canvases[0], "en"), "新对话");
});

test("time and plural display respond to locale without changing the timestamp", () => {
	assert.equal(formatElapsedSeconds(0, "en"), "0 seconds");
	assert.equal(formatElapsedSeconds(61, "en"), "1 minute 1 second");
	assert.equal(formatElapsedSeconds(122, "en"), "2 minutes 2 seconds");
	assert.equal(formatElapsedSeconds(61, "zh-CN"), "1分钟 1秒");
	const now = +new Date(2026, 11, 4, 12);
	assert.equal(calendarGroup(now - 86400000, now, "en"), "Yesterday");
	assert.equal(calendarGroup(now - 86400000, now, "zh-CN"), "昨天");
});

test("title prompts follow user content and do not depend on UI language", async () => {
	const messages = [{ id: "m", role: "user", blocks: [{ kind: "text", text: "Help me understand the structure of this application" }] }] as ChatMessage[];
	try {
		await i18n.changeLanguage("zh-CN");
		const chineseUI = buildTitlePrompt(messages);
		await i18n.changeLanguage("en");
		assert.equal(buildTitlePrompt(messages), chineseUI);
		assert.match(chineseUI!, /3–6 个单词/);
		assert.match(chineseUI!, /使用与用户相同的语言/);
	} finally { await i18n.changeLanguage("zh-CN"); }
});
