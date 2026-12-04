import assert from "node:assert/strict";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";
const origin = process.argv[2] ?? "http://localhost:1421";
const browser = await chromium.launch({ headless: true, channel: "msedge" });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: "en-US", reducedMotion: "reduce" });
		const errors = []; page.on("pageerror", error => errors.push(error.message));
		const language = value => page.evaluate(async value => (await import("/src/i18n/runtime.ts")).setLanguagePreference(value), value);
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&theme=${theme}&lang=zh-CN`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		const boundary = await page.evaluate(async () => {
			const { readFile } = await import("/src/workbench/projectWorkbench.ts");
			const { imageGenerationNative } = await import("/src/workbench/imageGeneration.ts");
			const { renderMessage, readMessage } = await import("/src/i18n/message.ts");
			const { setLanguagePreference } = await import("/src/i18n/runtime.ts");
			const original = window.__TAURI_INTERNALS__.invoke;
			let exported;
			window.__TAURI_INTERNALS__.invoke = async (command, args) => {
				if (command === "read_project_file" || command === "save_image_generation_service") throw { code: "native:operationFailed", detail: "fixture diagnostic" };
				if (command === "export_image_generation_asset") { exported = args; return true; }
				return original(command, args);
			};
			try {
				const errors = [];
				for (const operation of [() => readFile("fixture", "test.txt"), () => imageGenerationNative.save({})]) {
					try { await operation(); } catch (error) { errors.push({ code: readMessage(error)?.code, text: renderMessage(error, "en") }); }
				}
				setLanguagePreference("en");
				await imageGenerationNative.export("fixture-image");
				return { errors, exported };
			} finally { window.__TAURI_INTERNALS__.invoke = original; setLanguagePreference("zh-CN"); }
		});
		assert.deepEqual(boundary.errors, Array.from({ length: 2 }, () => ({ code: "native:operationFailed", text: "Operation failed\nfixture diagnostic" })));
		assert.deepEqual(boundary.exported, { id: "fixture-image", uiLanguage: "en" });
		await page.getByRole("navigation", { name: "工作区工具" }).getByRole("button", { name: "文件", exact: true }).click();
		await page.getByRole("tab", { name: "提交", exact: true }).click();
		await page.locator(".git-panel").getByRole("textbox", { name: "提交信息" }).fill("用户提交 / keep draft");
		await page.locator('.git-change-row input[type="checkbox"]').first().check();
		const selection = await page.locator('.git-change-row input:checked').count();
		const calls = () => page.evaluate(() => window.skiffPreview.commands.filter(item => /^(get_project_|commit_|rollback_|rpc_start|rpc_stop)/.test(item.command)).map(item => item.command));
		const before = await calls();
		await language("en");
		assert.equal(await page.getByRole("textbox", { name: "Commit message", exact: true }).inputValue(), "用户提交 / keep draft");
		await page.getByRole("checkbox", { name: "Select all Changes", exact: true }).waitFor();
		assert.equal(await page.locator('.git-change-row input:checked').count(), selection);
		await page.getByRole("button", { name: "Commit and Push", exact: true }).click();
		await language("zh-CN");
		await page.getByRole("dialog", { name: "推送提交", exact: true }).getByRole("button", { name: "取消", exact: true }).click();
		assert.deepEqual(await calls(), before);
		await language("en");
		await page.screenshot({ path: `features/042-bilingual-ui/screenshots/git-en-${theme}.png` });
		await page.goto(`${origin}/tests/preview.html?fixture=browser&theme=${theme}&lang=zh-CN`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		await page.evaluate(() => window.skiffPreview.browser.set("browser-a", { control: "ai", url: "https://example.test/用户路径" }));
		await page.locator('.browser-screen[data-phase="live"]').waitFor();
		await page.locator(".composer-input").fill("保留浏览草稿");
		await page.getByRole("button", { name: "最大化浏览器", exact: true }).click();
		await page.evaluate(() => { window.savedBrowserCanvas = document.querySelector(".browser-screen canvas"); });
		const browserCalls = () => page.evaluate(() => window.skiffPreview.commands.filter(item => /^(browser_|rpc_start|rpc_stop)/.test(item.command)).map(item => item.command));
		const browserBefore = await browserCalls();
		await language("en");
		assert.equal(await page.evaluate(() => document.querySelector(".browser-screen canvas") === window.savedBrowserCanvas), true);
		assert.equal(await page.locator(".browser-workspace.is-maximized").count(), 1);
		assert.deepEqual(await browserCalls(), browserBefore);
		await page.screenshot({ path: `features/042-bilingual-ui/screenshots/browser-en-${theme}.png` });
		await language("zh-CN");
		await page.getByRole("button", { name: "还原浏览器宽度", exact: true }).click();
		assert.equal(await page.locator(".composer-input").inputValue(), "保留浏览草稿");
		assert.deepEqual(errors, []);
		await page.close();
	}
} finally { await browser.close(); }
console.log("Git selection, commit draft/confirmation, browser canvas/control and chat draft survive language switching in both themes.");
