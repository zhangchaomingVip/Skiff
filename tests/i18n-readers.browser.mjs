import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";

const origin = process.argv[2] ?? "http://localhost:1421";
const output = "features/042-bilingual-ui/screenshots";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "en-US", reducedMotion: "reduce" });
		page.setDefaultTimeout(15000);
		const errors = [];
		page.on("pageerror", error => errors.push(error.message));
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&theme=${theme}&document=code&lang=zh-CN`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		const language = async value => {
			await page.evaluate(async value => (await import("/src/i18n/runtime.ts")).setLanguagePreference(value), value);
			await page.waitForFunction(value => document.documentElement.lang === value, value);
		};
		const state = () => page.evaluate(async () => (await import("/tests/code-reader.fixture.mjs")).inspectCodeReader());
		await page.getByRole("navigation", { name: "工作区工具" }).getByRole("button", { name: "文件", exact: true }).click();
		await page.locator('.file-tree-row[title="Greeter.java"]').click();
		await page.locator('.code-reader[data-language-status="ready"]').waitFor();
		await page.getByRole("toolbar", { name: "代码阅读工具" }).getByRole("button", { name: "折叠全部", exact: true }).click();
		await page.getByRole("toolbar", { name: "代码阅读工具" }).getByRole("button", { name: "查找", exact: true }).click();
		await page.getByRole("textbox", { name: "查找代码", exact: true }).fill("greet");
		await page.getByRole("textbox", { name: "查找代码", exact: true }).press("Enter");
		await page.evaluate(() => { window.savedEditor = document.querySelector(".cm-editor"); window.savedSearch = document.querySelector('.cm-search input[name="search"]'); });
		const before = await state();
		const reads = await page.evaluate(() => window.codeFixture.reads.length);
		await page.screenshot({ path: `${output}/code-reader-zh-${theme}.png`, animations: "disabled" });
		await language("en");
		await page.getByRole("toolbar", { name: "Code reading tools" }).waitFor();
		assert.equal(await page.getByRole("textbox", { name: "Find", exact: true }).inputValue(), "greet");
		assert.equal(await page.evaluate(() => document.querySelector(".cm-editor") === window.savedEditor && document.querySelector('.cm-search input[name="search"]') === window.savedSearch), true);
		assert.deepEqual(await state(), before);
		assert.equal(await page.evaluate(() => window.codeFixture.reads.length), reads);
		await page.getByRole("textbox", { name: "Source code", exact: true }).waitFor();
		await page.screenshot({ path: `${output}/code-reader-en-${theme}.png`, animations: "disabled" });
		await page.getByRole("textbox", { name: "Find", exact: true }).press("Escape");
		await page.getByRole("toolbar", { name: "Code reading tools" }).getByRole("button", { name: "Go to line", exact: true }).click();
		await page.getByRole("textbox", { name: /^Go to line/ }).fill("20");
		await language("zh-CN");
		assert.equal(await page.getByRole("textbox", { name: /^跳转到行/ }).inputValue(), "20");
		await page.getByRole("textbox", { name: /^跳转到行/ }).press("Enter");
		await page.waitForFunction(async () => (await (await import("/tests/code-reader.fixture.mjs")).inspectCodeReader()).line === 20);
		await page.locator('.file-tree-row[title="README.md"]').click();
		await page.getByRole("toolbar", { name: "文档阅读工具" }).waitFor();
		await page.getByRole("toolbar", { name: "文档阅读工具" }).getByRole("button", { name: "查找", exact: true }).click();
		await page.getByRole("textbox", { name: "查找文档内容", exact: true }).fill("AI");
		await page.waitForTimeout(200);
		await page.evaluate(() => { window.savedArticle = document.querySelector(".document-markdown"); });
		await language("en");
		assert.equal(await page.getByRole("textbox", { name: "Find in document", exact: true }).inputValue(), "AI");
		assert.equal(await page.evaluate(() => window.savedArticle === document.querySelector(".document-markdown")), true);
		assert.match(await page.locator(".document-markdown").innerText(), /阅读与 review/);
		await page.screenshot({ path: `${output}/markdown-reader-en-${theme}.png`, animations: "disabled" });
		await page.setViewportSize({ width: 600, height: 900 });
		await page.screenshot({ path: `${output}/readers-narrow-en-${theme}.png`, animations: "disabled" });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
		await page.setViewportSize({ width: 1200, height: 900 });
		await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
		assert.deepEqual(errors, []);
		await page.close();
	}
} finally { await browser.close(); }
console.log("Reader language switching, editor identity, selection, folding, searches, native-read isolation and themes passed.");
