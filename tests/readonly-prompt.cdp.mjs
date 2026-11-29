import assert from "node:assert/strict";
import { join } from "node:path";
import { SKIFF_PREAMBLE } from "../src-tauri/src/pi_extensions/system_prompt.js";

export const retiredPromptMarker = "SKIFF_RETIRED_CUSTOM_PROMPT_MUST_NOT_REACH_MODEL";

export async function verifyReadOnlyPrompt(page, requests, reply, artifacts) {
	await page.keyboard.press("Control+Comma");
	const settings = page.locator(".settings-workspace");
	await page.getByRole("navigation", { name: "设置分类" }).getByRole("button", { name: "对话", exact: true }).click();
	await settings.getByRole("heading", { name: "当前对话指令", exact: true }).waitFor();
	assert.equal(await settings.locator(".prompt-settings").getByRole("textbox").count(), 0);
	assert.equal(await settings.getByRole("button", { name: "保存并重启" }).count(), 0);
	assert.equal(await settings.locator(".prompt-system").evaluate((node) => !!(node.compareDocumentPosition(document.querySelector(".title-model-settings")) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
	await settings.getByRole("button", { name: "查看完整指令", exact: true }).click();
	const reader = page.getByRole("dialog", { name: "当前对话指令 · 完整提示词" });
	assert.equal(await reader.locator(".prompt-reader-content").textContent(), requests[0].systemText);
	await page.keyboard.press("Escape");
	await reader.waitFor({ state: "detached" });
	await page.screenshot({ path: join(artifacts, "readonly-prompt-cdp.png") });
	await page.getByRole("button", { name: "返回工作区", exact: true }).click();
	await page.reload({ waitUntil: "domcontentloaded" });
	await page.fill(".composer-input", "重新加载后再次验证只读指令。");
	await page.click(".send-btn", { timeout: 60000 });
	await page.waitForFunction((reply) => [...document.querySelectorAll(".md")].filter((node) => node.textContent.includes(reply)).length >= 2, reply, { timeout: 90000 });
	assert.equal(requests.length, 2);
	for (const request of requests) {
		assert.ok(request.systemText.includes(SKIFF_PREAMBLE), "Built-in identity remains active");
		assert.ok(!request.systemText.includes(retiredPromptMarker), "Legacy preferences must not reach pi, including after session restoration");
		assert.ok(!request.systemText.includes("You can inspect PI_* environment variables"));
		assert.ok(request.systemText.includes("Use read to examine files"));
	}
	console.log("PASS read-only instructions: default top overview, full prompt reader, no editor, legacy stored instructions ignored before and after reload");
}
