import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";

const origin = process.argv[2] ?? "http://localhost:1421";
const browser = await chromium.launch({ headless: true, channel: "msedge" });
await mkdir("dist/markdown-reader", { recursive: true });

try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, permissions: ["clipboard-read", "clipboard-write"] });
		page.setDefaultTimeout(12000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const viewMode = async (name) => {
			await page.locator(".preview-header").click({ button: "right" });
			await page.getByRole("menuitem", { name, exact: true }).click();
		};
		const tool = (name) => page.getByRole("navigation", { name: "工作区工具" }).getByRole("button", { name, exact: true });
		const open = (path) => page.locator(`.file-tree-row[title="${path}"]`).click();
		const reader = page.locator(".document-scroll");
		const body = page.locator(".document-markdown");
		const scrollTo = async (top) => {
			await reader.dispatchEvent("wheel");
			await reader.evaluate((element, top) => { element.scrollTop = top; }, top);
			await page.waitForFunction((top) => Math.abs(document.querySelector(".document-scroll").scrollTop - top) < 3, top);
			await page.evaluate(() => new Promise(requestAnimationFrame));
		};
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&theme=${theme}&document=reader`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		await tool("文件").click();
		await open("docs");
		await open("docs/followup.md");
		await body.locator("h1").waitFor();
		assert.equal(await page.locator(".preview-mode").count(), 0, "The preview header has no mode toggle");
		assert.equal(await page.locator(".diff-preview").count(), 0);
		assert.equal(await page.locator(".preview-subheader").count(), 0);
		assert.equal(await body.locator("table").count(), 1);
		assert.equal(await body.locator('input[type="checkbox"]:checked').count(), 1);
		assert.equal(await body.locator(".source-lines, .sources-pill, .citation-badge, .code-expand").count(), 0);
		assert.equal(await page.evaluate(() => window.__unsafeDocumentExecuted), undefined);
		assert.equal(await body.locator("script").count(), 0);
		await page.waitForFunction(() => document.querySelector(".document-image img")?.naturalWidth > 0);
		assert.equal(await reader.evaluate((element) => element.scrollWidth <= element.clientWidth), true, "Paragraphs and tables never widen the document scroller");
		assert.equal(await body.evaluate((element) => getComputedStyle(element).fontSize), "16px");
		await page.getByRole("button", { name: "复制 Markdown 原文", exact: true }).click();
		await page.getByRole("button", { name: "复制 Markdown 原文", exact: true }).getByText("已复制").waitFor();
		assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n"), await page.evaluate(() => window.readerFixture.files["docs/followup.md"]));
		assert.equal(await page.locator('.file-tree-row[title="docs/followup.md"] .file-type-icon').getAttribute("data-file-type"), "markdown");
		await page.screenshot({ path: `dist/markdown-reader/${theme}.png`, animations: "disabled" });

		await page.getByRole("button", { name: "目录", exact: false }).filter({ hasNot: page.locator("svg") }).first().click();
		const outline = page.getByRole("navigation", { name: "文档目录" });
		assert.equal(await outline.locator("button").count(), 16);
		assert.deepEqual(await body.locator('h2[id^="document-重复标题"]').evaluateAll((elements) => elements.map((element) => element.id)), ["document-重复标题", "document-重复标题-1"]);
		await outline.getByRole("button", { name: "验收清单", exact: true }).click();
		await page.waitForFunction(() => document.activeElement?.id === "document-验收清单");
		assert.ok(await reader.evaluate((element) => element.scrollTop) > 200);
		await page.getByRole("button", { name: /^目录/ }).click();

		await page.keyboard.press("Control+f");
		const find = page.getByRole("textbox", { name: "查找文档内容" });
		await find.fill("验收通过");
		await page.waitForFunction(() => document.querySelector(".document-find [role=status]")?.textContent === "1 / 2");
		assert.equal(await page.evaluate(() => CSS.highlights.get("document-find").size), 2, "Search includes text split by emphasis");
		assert.equal(await page.evaluate(() => CSS.highlights.get("document-current")?.size), 1);
		await find.press("Enter");
		assert.equal(await page.locator(".document-find [role=status]").textContent(), "2 / 2");
		await find.press("Shift+Enter");
		assert.equal(await page.locator(".document-find [role=status]").textContent(), "1 / 2");
		await find.fill("不存在的关键词");
		await page.waitForFunction(() => document.querySelector(".document-find [role=status]")?.textContent === "无匹配");
		await find.press("Escape");
		await page.waitForFunction(() => !document.querySelector(".document-find"));

		await scrollTo(650);
		await viewMode("查看 Diff");
		await page.locator(".diff-preview").waitFor();
		await viewMode("查看文件");
		await body.locator("h1").waitFor();
		await page.waitForFunction(() => Math.abs(document.querySelector(".document-scroll").scrollTop - 650) < 3);
		await open("docs/api.md");
		await body.locator("h1").filter({ hasText: "接口约定" }).waitFor();
		await page.locator(".preview-tab-open").filter({ hasText: "followup.md" }).click();
		await page.waitForFunction(() => Math.abs(document.querySelector(".document-scroll").scrollTop - 650) < 3);
		await page.getByRole("button", { name: "返回对话", exact: true }).click();
		await tool("文件").click();
		await reader.waitFor({ state: "visible" });
		assert.ok(Math.abs(await reader.evaluate((element) => element.scrollTop) - 650) < 3);

		await scrollTo(0);
		await body.getByRole("link", { name: "接口约定", exact: true }).click();
		await body.locator("h1").filter({ hasText: "接口约定" }).waitFor();
		await page.waitForFunction(() => document.activeElement?.id === "document-字段说明");
		assert.ok(await reader.evaluate((element) => element.scrollTop) > 100);
		await page.getByRole("button", { name: "上一文档", exact: true }).click();
		await body.locator("h1").filter({ hasText: "前端联调跟进" }).waitFor();
		assert.ok(await reader.evaluate((element) => element.scrollTop) < 3);
		await body.getByRole("link", { name: "官方说明" }).click();
		assert.deepEqual(await page.evaluate(() => window.readerFixture.urls), ["https://example.com/docs"]);
		assert.ok(page.url().startsWith(`${origin}/tests/preview.html`));
		await body.getByRole("link", { name: "失效章节" }).click();
		await page.getByText("未找到章节：不存在", { exact: true }).waitFor();
		await body.getByRole("link", { name: "不支持的链接" }).click();
		await page.getByText("仅支持项目内文件、章节链接和 HTTP(S) 网页", { exact: true }).waitFor();
		assert.equal(await body.getByRole("link", { name: "不支持的链接" }).getAttribute("href"), "#document-link");
		await body.getByRole("link", { name: "越界文件" }).click();
		await page.getByText("链接超出了当前项目目录", { exact: true }).waitFor();
		assert.ok((await page.evaluate(() => window.readerFixture.reads)).every((item) => !item.path.includes("..")));
		await page.getByRole("button", { name: "关闭提示" }).click();
		await body.getByRole("link", { name: "失效文件" }).click();
		await page.getByText("无法预览这个文件", { exact: true }).waitFor();
		await page.getByRole("button", { name: "上一文档", exact: true }).click();
		await body.locator("h1").waitFor();

		await body.getByRole("button", { name: "放大图片：模块关系图", exact: true }).click();
		await page.getByRole("dialog", { name: "图片预览" }).waitFor();
		await page.keyboard.press("Escape");
		await scrollTo(400);
		assert.equal(await page.getByRole("button", { name: "刷新文件预览", exact: true }).count(), 0);
		await page.getByRole("button", { name: "关闭 followup.md", exact: true }).click();
		await body.locator("h1").waitFor();
		await page.evaluate(() => { window.readerFixture.failNext = true; });
		await open("docs/followup.md");
		await page.getByText("无法预览这个文件", { exact: true }).waitFor();
		await page.getByRole("button", { name: "重试", exact: true }).click();
		await page.waitForFunction(() => Math.abs(document.querySelector(".document-scroll")?.scrollTop - 400) < 3);
		// Reopening changed FIFO order; keep only the source document before the four-document navigation.
		await page.getByRole("button", { name: "关闭 api.md", exact: true }).click();
		// Four linked documents exceed the three-tab FIFO cap; back must reopen evicted documents.
		await body.getByRole("link", { name: "接口约定", exact: true }).click();
		await body.locator("h1").filter({ hasText: "接口约定" }).waitFor();
		await body.getByRole("link", { name: "发布契约", exact: true }).click();
		await body.getByRole("link", { name: "第四篇文档", exact: true }).click();
		await body.locator("h1").filter({ hasText: "第四篇文档" }).waitFor();
		assert.equal(await page.locator(".preview-tab").count(), 3);
		assert.equal(await page.locator(".preview-tab-open").filter({ hasText: "followup.md" }).count(), 0);
		for (const title of ["发布契约", "接口约定", "前端联调跟进"]) {
			await page.getByRole("button", { name: "上一文档", exact: true }).click();
			await body.locator("h1").filter({ hasText: title }).waitFor();
		}

		await page.getByRole("button", { name: "专注阅读", exact: true }).click();
		assert.equal(await page.locator(".workbench-panel").count(), 0);
		await page.getByRole("button", { name: "退出专注", exact: true }).click();
		await page.locator(".workbench-panel").waitFor();
		await page.getByRole("button", { name: "专注阅读", exact: true }).click();
		assert.equal(await page.locator(".workbench-panel").count(), 0);
		await viewMode("查看 Diff");
		await page.locator(".diff-preview").waitFor();
		await page.locator(".workbench-panel").waitFor();
		await viewMode("查看文件");
		await body.locator("h1").waitFor();
		await scrollTo(0);
		await page.setViewportSize({ width: 600, height: 850 });
		const drawer = page.getByRole("dialog", { name: "项目与对话导航" });
		await page.waitForFunction(() => document.querySelector("dialog[open]") !== null, undefined, { timeout: 2000 }).catch(() => {});
		if (await drawer.isVisible()) { await page.keyboard.press("Escape"); await drawer.waitFor({ state: "hidden" }); }
		await reader.waitFor({ state: "visible" });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		assert.equal(await reader.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
		await page.screenshot({ path: `dist/markdown-reader/${theme}-narrow.png`, animations: "disabled" });
		await page.getByRole("button", { name: /^目录/ }).click();
		await outline.getByRole("button", { name: "验收清单", exact: true }).click();
		await outline.waitFor({ state: "hidden" });
		await page.setViewportSize({ width: 1440, height: 1000 });
		await tool("文件").click();
		await open("docs/large.md");
		await page.getByText("这篇文档较大，渲染可能需要一些时间", { exact: true }).waitFor();
		assert.equal(await page.getByRole("button", { name: "查看源码", exact: true }).count(), 0);
		await page.getByRole("button", { name: "仍然渲染", exact: true }).click();
		await body.locator("h1").filter({ hasText: "大型文档" }).waitFor();
		await open("docs/empty.md");
		await reader.waitFor();
		assert.equal(await body.innerText(), "");
		await open("docs/plain.ts");
		await page.locator(".source-preview").waitFor();
		assert.equal(await page.locator(".diff-preview").count(), 0, "Plain source files open in view mode");
		// A slow old file read must not replace the newly selected Markdown document.
		await page.evaluate(() => {
			const invoke = window.__TAURI_INTERNALS__.invoke;
			window.__TAURI_INTERNALS__.invoke = async (command, args) => {
				if (command === "read_project_file" && args.path === "docs/api.md") return new Promise((resolve) => { window.releaseReader = async () => resolve(await invoke(command, args)); });
				return invoke(command, args);
			};
		});
		await open("docs/api.md");
		await page.getByText("正在读取…", { exact: true }).waitFor();
		await open("docs/followup.md");
		await body.locator("h1").filter({ hasText: "前端联调跟进" }).waitFor();
		await page.evaluate(() => window.releaseReader());
		assert.equal(await body.locator("h1").innerText(), "前端联调跟进");
		// At a 200% page scale, controls and long code/table content remain inside the workspace.
		await page.evaluate(() => { document.documentElement.style.zoom = "2"; });
		assert.equal(await reader.evaluate((element) => element.scrollWidth <= element.clientWidth), true);
		await page.screenshot({ path: `dist/markdown-reader/${theme}-zoom.png`, animations: "disabled" });
		await page.evaluate(() => { document.documentElement.style.zoom = ""; });
		await page.getByRole("button", { name: "复制代码", exact: true }).click();
		await page.getByRole("button", { name: "复制代码", exact: true }).getByText("已复制").waitFor();
		// Extracting the shared code block keeps the chat's default long-code folding intact.
		await page.evaluate(async () => {
			const { renderChatMarkdown } = await import("/tests/markdown-reader.fixture.mjs");
			await renderChatMarkdown("~~~ts\n" + "const example = 1;\n".repeat(30) + "~~~");
		});
		const chatCode = page.locator(".reader-chat-fixture");
		await chatCode.locator(".code-block pre.collapsed").waitFor();
		await chatCode.getByRole("button", { name: "展开完整代码", exact: true }).click();
		assert.equal(await chatCode.locator(".code-block pre.collapsed").count(), 0);
		await chatCode.getByRole("button", { name: "切换代码自动换行", exact: true }).click();
		await chatCode.locator(".code-block pre.wrap").waitFor();
		assert.deepEqual(errors, []);
		await page.close();
		console.log(`${theme}: Markdown/GFM, copy source, safe links and images, headings, search, reading/Diff modes, reopen/retry, scroll restore, focus, narrow layout and large files passed.`);
	}
} finally { await browser.close(); }
