import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { chromium } = require("../.playwright-cli/node_modules/playwright-core");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
await mkdir("dist/claude", { recursive: true });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
		const errors = []; page.on("pageerror", error => errors.push(error.message));
		await page.goto(`http://localhost:1421/tests/preview.html?theme=${theme}`);
		await page.locator(".composer-input").waitFor();
		await page.waitForFunction(() => !document.querySelector(".session-loading"));
		await page.keyboard.press("Control+n");
		await page.getByRole("button", { name: "选择 Harness", exact: true }).click();
		await page.getByRole("option", { name: "选择 Claude Harness", exact: true }).click();
		await page.waitForFunction(() => document.querySelector(".model-trigger")?.textContent.includes("跟随 Claude 配置"));
		await page.getByRole("button", { name: "选择模型", exact: true }).click();
		const modelSearch = page.getByRole("combobox", { name: "搜索 Claude 模型", exact: true });
		await page.getByRole("option", { name: "选择 claude claude-opus-4-8", exact: true }).waitFor();
		await page.getByRole("option", { name: "选择 claude claude-opus-5-5", exact: true }).waitFor();
		await page.waitForTimeout(350);
		await page.screenshot({ path: `dist/claude/model-picker-list-${theme}.png` });
		await modelSearch.fill("Opus 4.8");
		await page.screenshot({ path: `dist/claude/model-picker-${theme}.png` });
		await page.getByRole("option", { name: "选择 claude claude-opus-4-8", exact: true }).click();
		await page.waitForFunction(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId)?.claudeSelection?.model === "claude-opus-4-8"; });
		await page.getByRole("option", { name: "选择 claude claude-opus-5-5", exact: true }).click();
		await page.waitForFunction(() => document.querySelector(".model-trigger")?.getAttribute("aria-busy") === "false" && document.querySelector(".model-trigger-name")?.textContent === "Claude Opus 5.5");
		await page.getByRole("radio", { name: "high", exact: true }).click();
		await page.waitForFunction(() => document.querySelector(".model-trigger-thinking")?.textContent.trim() === "high");
		await page.keyboard.press("Escape");
		assert.match(await page.locator(".model-trigger").textContent(), /Claude Opus 5\.5 high/);
		await page.locator(".composer-input").fill("Claude 浏览器验证");
		await page.getByRole("button", { name: "发送消息", exact: true }).click();
		await page.getByText("Claude 预览回复", { exact: true }).waitFor();
		assert.equal(await page.locator(".harness-trigger").count(), 0);
		await page.waitForFunction(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return !!w.chats.find(c => c.id === w.activeId)?.claudeSessionId; });
		await page.goto(`http://localhost:1421/tests/preview.html?theme=${theme}&restore=1`); await page.getByText("Claude 预览回复", { exact: true }).waitFor();
		for (const width of [1200, 360]) {
			await page.setViewportSize({ width, height: 900 });
			if (await page.getByRole("dialog", { name: "项目与对话导航", exact: true }).count()) await page.keyboard.press("Escape");
			await page.screenshot({ path: `dist/claude/preview-${theme}-${width}.png` });
		}
		assert.deepEqual(errors, []); await page.close(); console.log(`PASS Claude preview ${theme}: selection, effort, send, restore and responsive layout`);
	}
} finally { await browser.close(); }
