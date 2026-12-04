import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = process.env.SKIFF_PLAYWRIGHT_DIR ? require(process.env.SKIFF_PLAYWRIGHT_DIR) : await import("playwright");
const origin = process.argv[2] ?? "http://localhost:1421";
const output = new URL("../features/042-bilingual-ui/screenshots/", import.meta.url);
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const errors = [];
const ready = (page) => page.waitForFunction(() => document.querySelector(".settings-workspace") || document.querySelector(".sidebar")?.dataset.connected === "true");
const open = async (page) => {
	await page.locator(".settings-trigger").click();
	await page.locator("#settings-language").waitFor();
};
const language = (page, value) => page.locator("#settings-language").selectOption(value);
const waitLanguage = (page, value) => page.waitForFunction((value) => document.documentElement.lang === value, value);
const snapshot = (page) => page.evaluate(() => ({
	processes: [...window.skiffPreview.processes.keys()],
	lifecycle: window.skiffPreview.commands.filter(({ command }) => command === "rpc_start" || command === "rpc_stop").length,
	workspace: localStorage.getItem("skiff.workspace.v1"),
}));
const layout = async (page) => {
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "No page overflow");
	assert.equal(await page.locator(".settings-workspace").evaluate((node) => node.scrollWidth > node.clientWidth), false, "Settings fit the viewport");
	await page.locator("#settings-language").scrollIntoViewIfNeeded();
	const rect = await page.locator("#settings-language").boundingBox();
	assert.ok(rect.x >= 0 && rect.x + rect.width <= page.viewportSize().width, "Language selector stays reachable");
	assert.equal(await page.locator(".settings-appearance .settings-row-title").evaluateAll((nodes) => nodes.some((node) => node.getBoundingClientRect().height / node.getBoundingClientRect().width > 2)), false, "Labels must not collapse into vertical text");
};
const screenshot = (page, name) => page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, output)), animations: "disabled" });

try {
	for (const theme of ["light", "dark"]) {
		const context = await browser.newContext({ locale: "en-US", viewport: { width: 1100, height: 800 } });
		const page = await context.newPage();
		page.on("pageerror", (error) => errors.push(String(error)));
		await page.goto(`${origin}/tests/preview.html?fixture=new-chat&theme=${theme}&lang=zh-CN`);
		await ready(page);
		await page.locator(".composer-input").fill("保留这份草稿 / keep this draft");
		await open(page);
		const before = await snapshot(page);
		await page.evaluate(() => { window.languageSelectBefore = document.querySelector("#settings-language"); });
		await language(page, "en");
		await waitLanguage(page, "en");
		assert.equal(await page.getByRole("heading", { name: "Appearance", exact: true }).count(), 1);
		assert.equal(await page.getByRole("navigation", { name: "Settings categories" }).count(), 1);
		assert.equal(await page.getByRole("button", { name: "Minimize", exact: true }).count(), 1);
		assert.equal(await page.getByLabel("Font size", { exact: true }).inputValue(), "15");
		assert.equal(await page.evaluate(() => window.languageSelectBefore === document.querySelector("#settings-language")), true, "Switching translates the mounted controls");
		assert.deepEqual(await snapshot(page), before, "Language changes must not restart sessions or edit the workspace");
		await layout(page);
		await screenshot(page, `appearance-en-${theme}`);
		await page.getByRole("button", { name: "Back to workspace", exact: true }).click();
		assert.equal(await page.getByRole("button", { name: "Code workspace", exact: true }).count(), 1);
		await open(page);
		await language(page, "system");
		assert.equal(await page.locator("#settings-language").inputValue(), "system", "Preference updates even when the resolved language is unchanged");
		await waitLanguage(page, "en");
		await page.evaluate(() => {
			Object.defineProperty(navigator, "languages", { configurable: true, value: ["zh-TW", "en-US"] });
			window.dispatchEvent(new Event("languagechange"));
		});
		await waitLanguage(page, "zh-CN");
		await language(page, "en");
		await page.evaluate(() => window.dispatchEvent(new Event("languagechange")));
		await waitLanguage(page, "en");
		await language(page, "zh-CN");
		await waitLanguage(page, "zh-CN");
		await screenshot(page, `appearance-zh-${theme}`);
		await page.getByRole("button", { name: "返回工作区", exact: true }).click();
		assert.equal(await page.locator(".composer-input").inputValue(), "保留这份草稿 / keep this draft");
		await open(page);
		await language(page, "en");
		await page.evaluate(() => {
			const url = new URL(location.href); url.searchParams.delete("lang"); url.searchParams.set("restore", "1"); history.replaceState(null, "", url);
		});
		await page.reload();
		await ready(page);
		await waitLanguage(page, "en");
		if (!(await page.locator("#settings-language").count())) await open(page);
		assert.equal(await page.locator("#settings-language").inputValue(), "en", "Explicit preference survives reload");
		await page.setViewportSize({ width: 600, height: 800 });
		await layout(page);
		await screenshot(page, `appearance-en-${theme}-narrow`);
		await page.setViewportSize({ width: 1200, height: 1000 });
		await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
		await layout(page);
		await screenshot(page, `appearance-en-${theme}-zoom`);
		await page.evaluate(() => { document.documentElement.style.zoom = ""; });
		// A second window changing preferences updates this mounted settings page.
		const sibling = await context.newPage();
		await sibling.route("**/tests/i18n-storage-peer", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Storage peer</title>" }));
		await sibling.goto(`${origin}/tests/i18n-storage-peer`);
		await sibling.evaluate(() => localStorage.setItem("skiff.language.v1", "zh-CN"));
		await waitLanguage(page, "zh-CN");
		assert.equal(await page.locator("#settings-language").inputValue(), "zh-CN");
		await context.close();
		console.log(`PASS ${theme}: switching, system changes, state, reload, cross-window sync and layout`);
	}

	const context = await browser.newContext({ locale: "en-US", viewport: { width: 1100, height: 800 } });
	const page = await context.newPage();
	page.on("pageerror", (error) => errors.push(String(error)));
	await page.goto(`${origin}/tests/preview.html?fixture=voyage-tool&lang=zh-CN`);
	await ready(page);
	await page.locator(".composer-input").fill("继续执行，切换界面语言不改变这条消息");
	await page.locator(".composer-input").press("Enter");
	await page.waitForFunction(() => [...window.skiffPreview.processes.values()].some((session) => session.isStreaming));
	await open(page);
	const running = await snapshot(page);
	const promptCount = await page.evaluate(() => window.skiffPreview.commands.filter(({ command, args }) => command === "rpc_send" && JSON.parse(args.message).type === "prompt").length);
	await language(page, "en");
	await waitLanguage(page, "en");
	assert.deepEqual(await snapshot(page), running);
	assert.equal(await page.evaluate(() => [...window.skiffPreview.processes.values()].some((session) => session.isStreaming)), true);
	assert.equal(await page.evaluate(() => window.skiffPreview.commands.filter(({ command, args }) => command === "rpc_send" && JSON.parse(args.message).type === "prompt").length), promptCount);
	// Simulate unavailable persistence after startup: the current window must still switch.
	await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("Blocked", "QuotaExceededError"); }; });
	await language(page, "zh-CN");
	await waitLanguage(page, "zh-CN");
	assert.equal(await page.locator("#settings-language").inputValue(), "zh-CN");
	await context.close();
	assert.deepEqual(errors, []);
	console.log("PASS running session and storage failure; no browser errors");
} finally {
	await browser.close();
}
