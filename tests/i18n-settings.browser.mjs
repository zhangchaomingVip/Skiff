import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.SKIFF_PLAYWRIGHT_DIR ?? "../.playwright-cli/node_modules/playwright-core");
const origin = process.argv[2] ?? "http://localhost:1421";
const output = new URL("../features/042-bilingual-ui/screenshots/", import.meta.url);
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const promptText = "Keep the original instructions / 保留原文。\n".repeat(100);
const snapshot = { content: "", sections: [{ name: "rules", text: promptText }, { name: "project_context", text: "Project instructions" }, { name: "extension_note", text: "Do not translate this unknown section." }] };

try {
	for (const theme of ["light", "dark"]) {
		const context = await browser.newContext({ viewport: { width: 1100, height: 850 }, locale: "en-US" });
		const page = await context.newPage();
		page.setDefaultTimeout(10000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(String(error)));
		await page.addInitScript((snapshot) => {
			window.i18nCalls = [];
			Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
				writeText: async (text) => { if (window.failCopy) throw Error("clipboard unavailable"); window.copiedText = text; },
			} });
			Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, set(bridge) {
				Object.defineProperty(window, "__TAURI_INTERNALS__", { value: bridge, writable: true, configurable: true });
				const invoke = bridge.invoke;
				bridge.invoke = async (command, args, ...rest) => {
					window.i18nCalls.push(command);
					if (command === "read_system_prompt") return snapshot;
					if (command === "get_web_search_status") return {
						provider: "tavily", configured: false, extensionInstalled: true, enabled: true,
						engines: ["tavily", "exa", "deepseek", "custom"].map((provider) => ({ provider, configured: false })),
					};
					return invoke(command, args, ...rest);
				};
			} });
		}, snapshot);
		await page.goto(`${origin}/tests/preview.html?fixture=archive&theme=${theme}&lang=zh-CN`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		const peer = await context.newPage();
		await peer.route("**/tests/i18n-preferences-peer", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Preferences peer</title>" }));
		await peer.goto(`${origin}/tests/i18n-preferences-peer`);
		await page.bringToFront();
		const switchTo = async (language) => {
			await peer.evaluate((language) => localStorage.setItem("skiff.language.v1", language), language);
			await page.waitForFunction((language) => document.documentElement.lang === language, language);
		};
		const calls = () => page.evaluate(() => window.i18nCalls.filter((name) => ["read_system_prompt", "rpc_start", "rpc_stop", "get_web_search_status", "browser_get_dependencies", "get_pi_auth_status", "get_log_dir"].includes(name)));
		const shot = (name) => page.screenshot({ path: fileURLToPath(new URL(`${name}-${theme}.png`, output)), animations: "disabled" });
		const nav = (name) => page.locator(".settings-nav").getByRole("button", { name, exact: true });
		const checkLayout = async () => {
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
			assert.equal(await page.locator(".settings-workspace").evaluate((node) => node.scrollWidth > node.clientWidth), false);
		};

		await page.locator(".settings-trigger").click();
		await nav("对话").click();
		await page.locator('.prompt-breakdown-row[data-section="rules"]').waitFor();
		await page.getByRole("button", { name: "按顺序", exact: true }).click();
		await page.locator('.prompt-breakdown-row[data-section="rules"]').click();
		const reader = page.locator("dialog.prompt-reader");
		const content = reader.locator(".prompt-reader-content");
		await content.evaluate((node) => { window.readerBefore = node; node.scrollTop = 160; });
		const beforeCalls = await calls();
		await switchTo("en");
		await reader.getByRole("heading", { name: "Current chat instructions · Behavior rules" }).waitFor();
		assert.equal(await content.textContent(), promptText);
		assert.equal(await content.evaluate((node) => node === window.readerBefore), true);
		assert.equal(await content.evaluate((node) => node.scrollTop), 160);
		assert.deepEqual(await calls(), beforeCalls, "Language updates must not reread instructions or reconnect engines");
		await reader.getByRole("button", { name: "Copy Behavior rules", exact: true }).click();
		assert.equal(await page.evaluate(() => window.copiedText), promptText);
		await switchTo("zh-CN");
		await reader.getByRole("status").filter({ hasText: "已复制" }).waitFor();
		await page.evaluate(() => { window.failCopy = true; });
		await reader.getByRole("button", { name: "复制行为规则", exact: true }).click();
		await switchTo("en");
		await reader.getByRole("status").filter({ hasText: "Copy failed" }).waitFor();
		await page.evaluate(() => { window.failCopy = false; });
		await shot("prompt-reader-en");
		await reader.getByRole("button", { name: "Close", exact: true }).click();
		assert.equal(await page.locator(".prompt-breakdown").getAttribute("data-sort"), "order");
		await shot("chat-settings-en");
		await page.getByRole("button", { name: "Select Title model", exact: true }).click();
		const picker = page.locator(".model-catalog-dialog");
		await picker.getByRole("combobox", { name: "Search providers or models" }).fill("deepseek");
		const identities = await picker.locator(".model-catalog-option").evaluateAll((rows) => rows.map((row) => row.id));
		await switchTo("zh-CN");
		assert.equal(await picker.getByRole("combobox", { name: "搜索提供商或模型" }).inputValue(), "deepseek");
		assert.deepEqual(await picker.locator(".model-catalog-option").evaluateAll((rows) => rows.map((row) => row.id)), identities);
		await switchTo("en");
		await shot("title-model-picker-en");
		await picker.locator(".model-catalog-option").first().click();
		const selectedTitle = await page.evaluate(() => JSON.parse(localStorage.getItem("skiff.titleModel.v1")));
		assert.ok(selectedTitle.primary.provider && selectedTitle.primary.id);
		await switchTo("zh-CN");
		assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("skiff.titleModel.v1"))), selectedTitle);

		await nav("联网与浏览器").click();
		await page.locator(".browser-settings .settings-disclosure > summary").click();
		const path = page.locator("#browser-cli-path");
		await path.fill("tools/agent-browser.exe");
		const beforeEditing = await calls();
		await page.evaluate(() => { window.pathBefore = document.querySelector("#browser-cli-path"); });
		await switchTo("en");
		assert.equal(await path.inputValue(), "tools/agent-browser.exe");
		assert.equal(await path.evaluate((node) => node === window.pathBefore), true);
		assert.match(await page.locator("#browser-cli-path-error").textContent(), /absolute path/);
		assert.equal(await page.getByRole("button", { name: "Save path", exact: true }).isDisabled(), true);
		assert.deepEqual(await calls(), beforeEditing);
		await path.fill("C:/mock/agent-browser.exe");
		await page.getByRole("button", { name: "Save path", exact: true }).click();
		await page.locator(".browser-status-result").filter({ hasText: "Custom path saved" }).waitFor();
		await switchTo("zh-CN");
		await page.locator(".browser-status-result").filter({ hasText: "已保存自定义路径" }).waitFor();
		await page.getByRole("button", { name: "自建 设置", exact: true }).click();
		await page.locator("#web-search-base").fill("http://127.0.0.1:8080");
		await page.locator("#web-search-key").fill("test-only-unsubmitted");
		const beforeCredentials = await calls();
		await switchTo("en");
		assert.equal(await page.getByLabel("Endpoint URL", { exact: true }).inputValue(), "http://127.0.0.1:8080");
		assert.equal(await page.getByLabel("Self-hosted API Key (optional)", { exact: true }).inputValue(), "test-only-unsubmitted");
		assert.equal(await page.locator(".web-search-note code").textContent(), "GET /search?format=json");
		assert.deepEqual(await calls(), beforeCredentials);
		assert.equal(await page.evaluate(() => window.i18nCalls.includes("save_web_search_key")), false, "Switching languages does not submit credentials");
		await checkLayout();
		await shot("web-browser-settings-en");
		await page.setViewportSize({ width: 600, height: 800 });
		await checkLayout();
		await shot("web-browser-settings-en-narrow");
		await page.setViewportSize({ width: 1100, height: 850 });
		await nav("About").click();
		await page.getByRole("heading", { name: "About", exact: true }).waitFor();
		await shot("about-en");
		const aboutCalls = await calls();
		await switchTo("zh-CN");
		await page.getByRole("heading", { name: "关于", exact: true }).waitFor();
		assert.deepEqual(await calls(), aboutCalls);
		await nav("返回工作区").click();
		if (!await page.locator(".chat-row").count()) await page.keyboard.press("Control+b");
		await page.locator(".chat-row").first().click({ button: "right" });
		await page.getByRole("menu").getByRole("button", { name: "从侧栏移除", exact: true }).click();
		const confirmation = page.getByRole("dialog", { name: "删除对话", exact: true });
		await confirmation.waitFor();
		await switchTo("en");
		const englishConfirmation = page.getByRole("dialog", { name: "Delete chat", exact: true });
		await englishConfirmation.getByRole("button", { name: "Confirm deletion", exact: true }).waitFor();
		await englishConfirmation.getByRole("button", { name: "Cancel deletion", exact: true }).click();
		assert.equal(await confirmation.count(), 0);
		assert.deepEqual(errors, []);
		await context.close();
		console.log(`PASS ${theme}: prompts, clipboard, model selection, browser paths, credential drafts, about and confirmations`);
	}
} finally {
	await browser.close();
}
