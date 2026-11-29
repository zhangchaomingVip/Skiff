import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("../.playwright-cli/node_modules/playwright-core");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
await mkdir("dist", { recursive: true });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
		const errors = []; page.on("pageerror", error => errors.push(String(error)));
		await page.goto(`http://localhost:1421/tests/preview.html?fixture=codex&theme=${theme}`);
		await page.locator(".composer-input").fill("统计测试");
		await page.getByRole("button", { name: "发送消息", exact: true }).click();
		await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]') && JSON.parse(localStorage.getItem("skiff.workspace.v1")).chats.some(c => c.codexThreadId));
		await page.evaluate(() => {
			const chat = JSON.parse(localStorage.getItem("skiff.workspace.v1")).chats.find(c => c.codexThreadId);
			const row = { chatId: chat.id, threadId: chat.codexThreadId, turnId: "one", model: "gpt-5.4", provider: "openai", startedAt: Date.now(), durationMs: 1250, status: "stop", usage: { input: 100, output: 50, cacheRead: 400, cacheWrite: 0 }, complete: true };
			window.skiffCodexUsage = [row, row, { ...row, turnId: "two", status: "aborted", usage: null, complete: false }, { ...row, threadId: "outside", turnId: "excluded" }];
		});
		await page.keyboard.press("Control+Comma");
		await page.getByRole("button", { name: "对话统计", exact: true }).click();
		const stats = page.getByRole("region", { name: "对话统计", exact: true });
		await stats.getByText("未定价", { exact: true }).first().waitFor();
		const kpi = label => stats.locator(".statistics-stat").filter({ has: page.getByText(label, { exact: true }) }).locator("dd").textContent();
		assert.equal(await kpi("Codex 轮次"), "2"); assert.equal(await kpi("Pi 请求"), "0");
		assert.equal(await kpi("消耗 Tokens"), "550"); assert.equal(await kpi("缓存命中率"), "80%");
		assert.equal(await stats.getByRole("table").locator("tbody tr").count(), 2);
		await stats.getByText("用量不完整", { exact: true }).waitFor();
		await stats.getByRole("group", { name: "趋势指标" }).getByRole("button", { name: "Codex 轮次", exact: true }).click();
		await stats.getByRole("heading", { name: "Codex 轮次趋势 · 按天" }).waitFor();
		await stats.getByRole("button", { name: "按项目", exact: true }).click();
		await stats.getByRole("columnheader", { name: "Codex 轮次", exact: true }).waitFor();
		assert.equal(await stats.getByRole("table").locator("tbody tr td").first().textContent(), "2");
		await stats.getByRole("button", { name: "记录明细", exact: true }).click();
		for (const width of [1200, 600, 360]) {
			await page.setViewportSize({ width, height: 900 });
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
			await page.screenshot({ path: `dist/codex-statistics-preview-${theme}-${width}.png` });
		}
		await stats.getByRole("group", { name: "统计模式" }).getByRole("button", { name: /设计生成/ }).click();
		assert.equal(await stats.getByRole("button", { name: "Codex 轮次", exact: true }).count(), 0);
		assert.equal(await stats.getByRole("table").count(), 0);
		assert.deepEqual(errors, []); console.log(`PASS Codex statistics ${theme}: scope, tokens, separate counts, unpriced usage, incomplete status, grouping, responsive themes`);
		await page.close();
	}
} finally { await browser.close(); }
