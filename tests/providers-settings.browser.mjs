// Run on the preview port: node tests/providers-settings.browser.mjs http://127.0.0.1:1423
// Uses the local mock bridge only: no real keys, no paid model calls.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = process.env.SKIFF_PLAYWRIGHT_DIR ? require(process.env.SKIFF_PLAYWRIGHT_DIR) : await import("playwright");
const origin = process.argv[2] ?? "http://127.0.0.1:1423";
const output = new URL(process.env.SKIFF_SETTINGS_SCREENSHOTS ?? "../features/019-settings-information-redesign/screenshots/", import.meta.url);
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
const dialog = () => page.locator(".settings-workspace");
const button = (name) => page.locator(".settings-workspace, .settings-nav").getByRole("button", { name, exact: true });
const loose = (pattern) => dialog().getByRole("button", { name: pattern });
const shot = (name) => page.screenshot({ animations: "disabled", path: new URL(`providers-settings-${name}.png`, output).pathname.replace(/^\/([A-Z]:)/, "$1") });
const pressed = (name) => button(name).getAttribute("aria-pressed");
const open = async () => { await page.keyboard.press("Control+Comma"); await dialog().waitFor(); };
const close = async () => { await button("返回工作区").click(); await dialog().waitFor({ state: "detached" }); };
const removeProvider = async (name) => {
	await button(`编辑 ${name}`).click();
	await button("删除").click();
	await page.getByRole("dialog", { name: "删除供应商", exact: true }).getByRole("button", { name: "确认删除" }).click();
	await page.locator("#relay-name").waitFor({ state: "detached" });
};

try {
	await page.addInitScript(() => {
		window.copiedValues = [];
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value) => window.copiedValues.push(value) } });
	});
	await page.goto(`${origin}/tests/preview.html?fixture=archive&theme=light`);
	await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
	await open();

	// 1. 供应商 is an entry of its own: providers only, no route rows.
	await button("供应商").click();
	assert.equal(await pressed("供应商"), "true");
	assert.equal(await button("编辑 官方直连").count(), 1, "Providers entry must list providers");
	assert.equal(await button("编辑 官方直连 的路线").count(), 0, "Providers entry must not list routes");
	await shot("providers-light");
	const providerRow = dialog().locator(".provider-relay-row").filter({ hasText: "官方直连" }).first();
	// Metadata is tags beside the subtitle, and the trailing cluster holds actions
	// only: nothing of variable width sits between the row's text and its switch.
	const layout = await providerRow.evaluate((row) => {
		const meta = row.querySelector(".provider-row-meta");
		const side = row.querySelector(".provider-row-side");
		return {
			tags: [...meta.querySelectorAll(".settings-badge")].map((tag) => tag.textContent.trim()),
			tagsInsideMeta: !!meta.querySelector(".provider-row-tags"),
			testInMeta: !!meta.querySelector(".provider-row-test-status"),
			sideBadges: side.querySelectorAll(".settings-badge").length,
			hasBar: getComputedStyle(row, "::before").backgroundColor,
		};
	});
	assert.equal(layout.tagsInsideMeta, true, "model count and key fingerprint are tags on the subtitle line");
	assert.equal(layout.testInMeta, true, "the speed test result is a tag too, not a loose value in the action column");
	assert.equal(layout.sideBadges, 0, "the trailing cluster carries actions only");
	assert.match(layout.tags.join(" "), /个模型/, "the model count survives as a tag");
	assert.equal(layout.hasBar, "rgba(0, 0, 0, 0)", "an enabled relay no longer draws the accent left bar");
	const spacing = await page.evaluate(() => {
		const list = document.querySelector(".provider-list"); const row = list.querySelector(".provider-relay-row");
		const meta = row.querySelector(".provider-row-meta"); const tags = row.querySelector(".provider-row-tags"); const actions = row.querySelector(".provider-row-actions");
		return { groupGap: getComputedStyle(list).gap, metaGap: getComputedStyle(meta).gap, tagGap: getComputedStyle(tags).gap, actionGap: getComputedStyle(actions).gap };
	});
	assert.deepEqual(spacing, { groupGap: "12px", metaGap: "6px", tagGap: "4px", actionGap: "6px" });
	const iconColor = await providerRow.locator(".provider-edit-button").evaluate((button) => getComputedStyle(button).color);
	const inactiveIconColor = await providerRow.evaluate((row) => { row.classList.add("disabled"); const color = getComputedStyle(row.querySelector(".provider-edit-button")).color; row.classList.remove("disabled"); return color; });
	assert.equal(inactiveIconColor, iconColor, "Disabling a provider must not dim its action icons");
	await providerRow.getByRole("button", { name: "复制 API 密钥 官方直连", exact: true }).click();
	assert.deepEqual(await page.evaluate(() => window.copiedValues), ["sk-mock-0000abcd"]);
	await providerRow.getByRole("button", { name: "测试连接 官方直连", exact: true }).click();
	await page.waitForFunction(() => window.skiffPreview.metadata.tests.some((record) => record.relayId === "r1"));
	assert.equal(await page.evaluate(() => window.skiffPreview.testRequests.at(-1).modelId), "deepseek-flash");
	await providerRow.getByText("137 ms", { exact: true }).waitFor();
	await page.evaluate(() => window.skiffPreview.deferTests(true));
	await providerRow.getByRole("button", { name: "测试连接 官方直连", exact: true }).click();
	await providerRow.locator(".provider-test-icon.is-spinning").waitFor();
	await page.waitForFunction(() => window.skiffPreview.pendingTests.length > 0);
	await page.evaluate(() => {
		window.skiffPreview.pendingTests.splice(0).forEach((pending) => pending.resolve({ ok: false, latencyMs: 10000, status: null, error: "timeout" }));
		window.skiffPreview.deferTests(false);
	});
	const failedStatus = providerRow.locator(".provider-row-test-status.is-error");
	await failedStatus.waitFor();
	assert.equal((await failedStatus.textContent()).trim(), "连接超时");
	const dangerColor = await page.evaluate(() => { const node = document.createElement("span"); node.style.color = "var(--danger)"; document.body.append(node); const color = getComputedStyle(node).color; node.remove(); return color; });
	assert.equal(await failedStatus.evaluate((node) => getComputedStyle(node).color), dangerColor);

	// 2. Directory → custom provider → live connection test → save.
	await button("添加供应商").click();
	await page.getByRole("textbox", { name: "搜索供应商" }).waitFor();
	await shot("provider-directory");
	await loose(/自定义供应商/).click();
	await page.locator("#relay-name").fill("验证中转");
	await page.locator("#relay-base").fill("https://api.example.com/v1");
	await page.locator("#relay-key").fill("sk-preview-key");
	await button("测试延迟").click();
	await dialog().getByText(/延迟 \d+ms · 密钥有效/).waitFor();
	await button("获取模型列表").click();
	await dialog().getByText(/获取到 \d+ 个模型/).waitFor();
	// A manually typed model ID saves with the provider like any discovered one.
	await button("添加模型").click();
	const draftIds = dialog().getByRole("textbox", { name: /^模型 ID / });
	await draftIds.last().fill("gpt-5.2");
	assert.equal(await draftIds.last().inputValue(), "gpt-5.2");
	// Testing remains optional; changing a model must clear its old evidence.
	await dialog().locator(".provider-model-test").first().getByRole("button", { name: "测试", exact: true }).click();
	await dialog().locator(".provider-model-test .test-result.ok").first().waitFor();
	const testedId = await page.evaluate(() => window.skiffPreview.testRequests.at(-1).modelId);
	const ids = dialog().getByRole("textbox", { name: /^模型 ID / });
	const testedIndex = await ids.evaluateAll((nodes, id) => nodes.findIndex((node) => node.value === id), testedId);
	await ids.nth(testedIndex).fill("deepseek-changed-model");
	assert.equal(await button("添加").isEnabled(), true, "Untested connections can be saved");
	await ids.nth(testedIndex).fill(testedId);
	await page.locator("#relay-name").fill("仅改名称");
	assert.equal(await button("添加").isEnabled(), true, "A label change does not invalidate connection evidence");
	await page.locator("#relay-name").fill("验证中转");
	await button("添加").click();
	await button("编辑 验证中转").waitFor();
	const notice = await dialog().getByRole("status").first().textContent();
	assert.match(notice, /已保存「验证中转」及 \d+ 个模型/, "Discovered models save on the provider page");
	assert.ok(await page.evaluate(() => window.skiffPreview.relays.find((relay) => relay.name === "验证中转")?.models.some((model) => model.modelId === "gpt-5.2")), "A typed model ID is stored on the provider itself");
	await shot("provider-saved");

	// 3. The saved provider keeps every model on itself.
	await button("编辑 验证中转").click();
	const savedModelIds = await dialog().getByRole("textbox", { name: /^模型 ID / }).evaluateAll((nodes) => nodes.map((node) => node.value));
	assert.ok(savedModelIds.includes("gpt-5.2"), "A typed model survives the save round trip");
	await button("取消").click();

	// 4. Both themes render, and the list fits a mobile viewport.
	await button("外观").click();
	await button("深色").click();
	await button("供应商").click();
	await shot("providers-dark");
	await page.setViewportSize({ width: 390, height: 844 });
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "Provider settings must fit a mobile viewport");
	assert.equal(await dialog().locator(".settings-content").evaluate((node) => node.scrollWidth > node.clientWidth), false, "Provider settings content must not overflow on mobile");
	assert.equal(await dialog().locator(".provider-list").evaluate((node) => node.scrollWidth > node.clientWidth), false, "Provider cards must not overflow on mobile");
	assert.equal(await dialog().locator(".provider-relay-row").first().evaluate((row) => {
		const title = row.querySelector(".provider-row-title strong"); const main = row.querySelector(".provider-relay-main").getBoundingClientRect(); const side = row.querySelector(".provider-row-side").getBoundingClientRect();
		return title.clientWidth >= title.scrollWidth && side.top >= main.bottom;
	}), true, "Mobile cards must preserve the provider name and place actions below its details");
	await shot("providers-mobile-dark");
	await page.setViewportSize({ width: 1100, height: 750 });

	// 5. Without providers the list explains the empty state.
	await button("供应商").click();
	for (const name of ["验证中转", "官方直连", "硅基低价", "官方"]) await removeProvider(name);
	// The status filter stays 启用-only after the row switches; clearing it reveals the empty state.
	await dialog().getByRole("button", { name: /^启用 / }).click();
	await dialog().getByText("还没添加供应商").waitFor();
	await shot("providers-empty");

	await close();
	assert.deepEqual(errors, []);
	console.log("PASS provider entry (list, directory, editor, connection test, save round trip, delete), dark theme, mobile layout and empty state");
} catch (error) {
	await shot("failure");
	console.error(errors);
	throw error;
} finally { await browser.close(); }
