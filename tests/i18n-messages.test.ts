import test from "node:test";
import assert from "node:assert/strict";
import { message, readMessage, renderMessage } from "../src/i18n/message";
import { legacyNativeMessage } from "../src/i18n/nativeMessages";
import catalog from "../src/i18n/nativeCatalog.json" with { type: "json" };
import { codexDialog, codexReply } from "../src/chat/codexState";

test("stored feedback and nested errors redraw without changing parameters", async () => {
	const notice = message("flow:projectError", { name: "项目目录不存在", detail: message("flow:imageLimit", { count: 1 }) });
	const before = readMessage(notice);
	assert.match(renderMessage(notice, "en"), /项目目录不存在: Add up to 1 image per message/);
	assert.match(renderMessage(notice, "zh-CN"), /项目目录不存在：每条消息最多添加 1 张图片/);
	assert.deepEqual(readMessage(notice), before);
	assert.equal(renderMessage("third-party failure: 用户内容", "en"), "third-party failure: 用户内容");
	assert.equal(renderMessage("skiff-message:{broken", "en"), "skiff-message:{broken");
});

test("every native template resolves to the matching catalog entry in both languages", () => {
	for (const entry of catalog) {
		const values = Object.fromEntries([...entry.zh.matchAll(/{{(value\d+)}}/g)].map((match, index) => [match[1], `param-${index}`]));
		const expand = (text: string) => text.replace(/{{(value\d+)}}/g, (_, key) => values[key]);
		const original = expand(entry.zh);
		const descriptor = legacyNativeMessage(original);
		assert.ok(descriptor, entry.code);
		assert.equal(renderMessage(descriptor, "en"), expand(entry.en), entry.source);
		assert.equal(renderMessage(descriptor, "zh-CN"), original, entry.source);
	}
});

test("English approval labels retain protocol values across a language switch", async () => {
	const event = { id: 23, method: "item/commandExecution/requestApproval", params: { availableDecisions: ["accept", "decline", "cancel"] } };
	const request = codexDialog(event)!;
	assert.deepEqual(request.options, ["accept", "decline", "cancel"]);
	assert.equal(renderMessage(request.optionLabels?.accept, "en"), "Allow once");
	assert.equal(renderMessage(request.optionLabels?.accept, "zh-CN"), "允许本次");
	assert.deepEqual(codexReply(event, { value: "accept" }), { decision: "accept" });
	assert.deepEqual(codexReply(event, { value: "decline" }), { decision: "decline" });
});
