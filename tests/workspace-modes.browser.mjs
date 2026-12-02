import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";
import { openDesignCanvas } from "./workspace-navigation.mjs";

const origin = process.argv[2] ?? "http://localhost:1421";
await mkdir("dist/workspace-modes", { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(15000);
const errors = []; page.on("pageerror", (error) => errors.push(String(error)));
const mode = (name) => page.getByRole("group", { name: "工作模式", exact: true }).getByRole("button", { name: name === "code" ? "Code 工作区" : "Design 设计室", exact: true });
const gallery = () => page.locator(".design-thread");
const prompt = () => page.getByRole("textbox", { name: "提示词 Prompt", exact: true });

try {
	for (const theme of ["light", "dark"]) {
		await page.setViewportSize({ width: 1600, height: 1000 });
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&theme=${theme}`);
		await page.locator(".composer-input").waitFor();
		await page.evaluate(() => {
			const workspace = JSON.parse(localStorage.getItem("skiff.workspace.v1"));
			const project = workspace.projects.find((item) => item.id === workspace.chats.find((chat) => chat.id === workspace.activeId).projectId);
			const image = (width, height, color) => { const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height; const context = canvas.getContext("2d"); context.fillStyle = color; context.fillRect(0, 0, width, height); return canvas.toDataURL("image/png"); };
			const service = { id: "studio", name: "本地设计验证", baseUrl: "http://127.0.0.1/v1", configured: true, keyHint: "…test", defaultModel: "test-image", models: [{ id: "test-image", sizes: ["1024x1024"] }] };
			localStorage.setItem("skiff.test.images.config", JSON.stringify({ services: [service], defaultServiceId: service.id, concurrencyLimit: 5 }));
			localStorage.setItem("skiff.test.images.jobs", JSON.stringify([[640, 900, "#90aaa4"], [900, 480, "#cdb6a5"], [480, 480, "#abb7ce"]].map(([width, height, color], index) => ({ id: `saved-${index}`, status: "completed", serviceId: service.id, serviceName: service.name, modelId: "test-image", prompt: `Studio 作品 ${index + 1}`, size: "1024x1024", quality: "auto", createdAt: Date.now() - index * 1000, path: image(width, height, color), projectRoot: project.path }))));
			localStorage.setItem("skiff.workspace.navigation.v1", JSON.stringify({ workspaceMode: "code", codeTool: "chats", designTool: "image-generation" }));
		});
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&persist=1&theme=${theme}`);
		await page.locator(".composer-input").fill("Code 草稿：保留工程上下文");
		// The title bar owns the mode switch and the rail only lists the tools of the
		// active mode, so no two indicators ever compete in the same column.
		assert.deepEqual(await page.locator(".activity-bar").first().locator("button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))), ["对话", "文件", "设置"], "The rail keeps only first-level views");
		assert.equal(await page.locator(".titlebar .workspace-mode-switcher").count(), 1, "The segmented mode switch sits in the title bar");
		assert.deepEqual(await page.locator(".titlebar .workspace-mode-switcher button").evaluateAll((buttons) => buttons.map((button) => button.innerText.trim())), ["Code", "Design"], "Each tab pairs its icon with a text label");
		assert.deepEqual(await page.locator(".titlebar button").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("aria-label"))), ["切换侧栏", "Code 工作区", "Design 设计室", "最小化", "最大化或还原", "关闭"]);
		const sidebarToggle = page.locator(".titlebar-mark .sidebar-toggle");
		assert.equal(await sidebarToggle.getAttribute("aria-expanded"), "true", "The corner toggle starts with the sidebar open");
		await sidebarToggle.click();
		assert.equal(await page.locator(".app.with-sidebar").count(), 0, "The corner toggle collapses the sidebar");
		assert.match(await sidebarToggle.getAttribute("title") ?? "", /展开侧栏/);
		await sidebarToggle.click();
		assert.equal(await page.locator(".app.with-sidebar").count(), 1, "The corner toggle reopens the sidebar");
		assert.equal(await sidebarToggle.getAttribute("aria-expanded"), "true");
		const processes = await page.evaluate(() => [...window.skiffPreview.processes.keys()]);
		assert.equal(await page.getByRole("navigation", { name: "工作区工具", exact: true }).getByRole("button", { name: "生图", exact: true }).count(), 0);
		await mode("design").click();
		assert.equal(await page.locator(".code-workspace").isVisible(), false);
		assert.equal(await page.locator(".header-actions button").count(), 0, "Design does not mount chat panel toggles");
		assert.equal(await page.getByRole("navigation", { name: "工作区工具", exact: true }).getByRole("button", { name: "对话", exact: true }).count(), 0);
		assert.equal(await page.getByRole("button", { name: "返回对话", exact: true }).count(), 0);

		// The home is a conversation: every prompt bubble above its own work.
		assert.equal(await page.getByRole("button", { name: "创作参数", exact: true }).count(), 0, "The collapse entry is gone");
		assert.equal(await page.locator(".design-composer[data-variant=hero]").isVisible(), true, "The composer is always open");
		assert.equal(await gallery().isVisible(), true, "Recent works sit directly above the composer");
		assert.equal(await gallery().locator(".generation-card").count(), 3, "Every seeded work appears in the home flow");
		await prompt().fill("Design 草稿：暖色海报");
		await page.screenshot({ path: `dist/workspace-modes/${theme}-home.png`, animations: "disabled" });

		// The same flow scopes to one canvas: works share a single reading column.
		await openDesignCanvas(page);
		await page.waitForFunction(() => [...document.querySelectorAll(".generation-card img")].every((image) => image.complete && image.naturalWidth > 0));
		assert.equal(await gallery().locator(".generation-card").evaluateAll((cards) => new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left))).size), 1, "Every work in the flow shares one column");
		await page.screenshot({ path: `dist/workspace-modes/${theme}-studio.png`, animations: "disabled" });
		assert.equal(await gallery().locator(".generation-gallery-grid").count(), 0, "The canvas flow is not a masonry gallery");
		await page.getByRole("navigation", { name: "创作", exact: true }).getByRole("button", { name: /^首页/ }).click();
		await page.locator(".design-thread").waitFor();
		await mode("code").click();
		assert.equal(await page.locator(".composer-input").inputValue(), "Code 草稿：保留工程上下文");
		await mode("design").click();
		assert.equal(await prompt().inputValue(), "Design 草稿：暖色海报");
		assert.deepEqual(await page.evaluate(() => [...window.skiffPreview.processes.keys()]), processes, "Switching workspaces must not restart pi");
		await page.getByRole("navigation", { name: "工作区工具", exact: true }).getByRole("button", { name: "生成视频", exact: true }).click();
		await prompt().fill("视频草稿：镜头缓缓推进");
		await mode("code").click();
		if (await page.locator("dialog[open][data-variant=drawer]").count()) await page.keyboard.press("Escape");
		await mode("design").click();
		assert.equal(await prompt().inputValue(), "视频草稿：镜头缓缓推进");
		await page.getByRole("navigation", { name: "工作区工具", exact: true }).getByRole("button", { name: "生图", exact: true }).click();
		assert.equal(await prompt().inputValue(), "Design 草稿：暖色海报");

		// Submitting inserts the task into the feed without leaving the page.
		await page.evaluate(() => window.skiffPreview.generation.setMode("pending"));
		await page.getByRole("button", { name: "生成图片", exact: true }).click();
		await gallery().getByText("正在生成图片…", { exact: true }).waitFor();
		assert.equal(await gallery().isVisible(), true, "The home flow stays in place");
		assert.equal(await page.locator(".design-composer[data-variant=hero]").count(), 1, "The composer stays mounted");
		await mode("code").click(); await mode("design").click();
		assert.equal(await gallery().locator(".generation-pending-card").count(), 1, "Pending work stays in the flow");
		await gallery().getByRole("button", { name: "停止等待", exact: true }).click();
		// A stopped task settles next to its own prompt in the scoped flow.
		await openDesignCanvas(page);
		await page.locator(".design-failure").filter({ hasText: "已停止等待" }).last().waitFor();
		const card = page.locator(".design-turn").filter({ hasText: "Studio 作品 1" }).locator(".design-result-card");
		await card.locator(".generation-card-media").hover();
		await card.getByRole("button", { name: /^更多作品操作/ }).click();
		await page.getByRole("menuitem", { name: "保存至当前项目", exact: true }).click();
		await page.getByRole("button", { name: "在 Code 中查看", exact: true }).waitFor();
		const saved = await page.evaluate(() => window.skiffPreview.designAssets.saves[0]);
		assert.match(saved.path, /^assets\//); assert.ok(saved.root);
		await page.getByRole("button", { name: "在 Code 中查看", exact: true }).click();
		assert.equal(await mode("code").getAttribute("aria-pressed"), "true");
		assert.equal(await page.locator(".code-workspace .file-workspace-view").isVisible(), true);
		await mode("design").click();
		// The studio owns its gallery: no project picker, no Code column, no project sync.
		const sidebar = page.getByRole("complementary", { name: "Design 导航", exact: true });
		assert.equal(await sidebar.getByRole("combobox").count(), 0, "Design does not bind a Code project");
		assert.equal(await page.getByRole("button", { name: "同步项目图片", exact: true }).count(), 0, "No project image sync entry");
		assert.deepEqual(await sidebar.getByRole("navigation").evaluateAll((navs) => navs.map((nav) => nav.getAttribute("aria-label"))), ["创作", "画布", "素材"], "The sidebar keeps the launcher, canvases and assets only");
		assert.equal(await page.getByRole("group", { name: "画廊视图", exact: true }).count(), 0, "The flow carries no status filter");
		assert.equal(await page.getByRole("group", { name: "画廊列数", exact: true }).count(), 0, "The flow carries no density switch");
		assert.equal(await gallery().getByText("Code", { exact: true }).count(), 0, "Code assets never appear in the studio");

		// The launcher resets on reload; the canvas scene is one click away.
		await page.reload();
		assert.equal(await mode("design").getAttribute("aria-pressed"), "true");
		await openDesignCanvas(page);
		await gallery().getByText("Studio 作品 1", { exact: false }).first().waitFor();

		await page.setViewportSize({ width: 600, height: 800 });
		assert.equal(await page.locator(".design-composer[data-variant=hero]").isVisible(), true, "The narrow studio keeps the composer above the feed");
		await page.screenshot({ path: `dist/workspace-modes/${theme}-narrow.png`, animations: "disabled" });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		await page.setViewportSize({ width: 390, height: 800 });
		await mode("code").click();
		if (await page.locator("dialog[open][data-variant=drawer]").count()) await page.keyboard.press("Escape");
		await mode("design").click();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		assert.equal(await page.locator(".design-composer textarea").isVisible(), true, "The narrow studio keeps its prompt entry");
		console.log(`PASS ${theme}: launcher, independent routes/drafts, live tasks, filters, project saves, decoupled studio, persistence and 390/600px layouts`);
	}
	assert.deepEqual(errors, []);
} finally { await browser.close(); }
