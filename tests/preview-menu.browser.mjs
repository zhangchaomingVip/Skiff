import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";

const origin = process.argv[2] ?? "http://localhost:1421";
const browser = await chromium.launch({ headless: true, channel: "msedge" });
await mkdir("dist/preview-menu", { recursive: true });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
		page.setDefaultTimeout(15000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		const menu = page.getByRole("menu", { name: "Greeter.java", exact: true });
		const item = (name) => page.getByRole("menuitem", { name, exact: true });
		const openMenu = async () => {
			await page.locator(".preview-header").click({ button: "right" });
			await menu.waitFor();
		};
		const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
		await page.goto(`${origin}/tests/preview.html?fixture=sidebar&theme=${theme}&document=code`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		await page.getByRole("navigation", { name: "工作区工具" }).getByRole("button", { name: "文件", exact: true }).click();
		await page.locator('.file-tree-row[title="Greeter.java"]').click();
		await page.locator('.code-reader[data-language-status="ready"]').waitFor();
		// The header keeps no mode toggle; Diff is reachable from the context menu only.
		assert.equal(await page.locator(".preview-mode").count(), 0);
		await page.evaluate(() => navigator.clipboard.writeText(""));
		await openMenu();
		assert.equal(await page.getByRole("menuitem").count(), 3);
		await page.screenshot({ path: `dist/preview-menu/${theme}.png`, animations: "disabled" });
		await item("复制文件路径").click();
		assert.equal(await clipboard(), "D:/workspace/Skiff/Greeter.java");
		assert.equal(await menu.count(), 0, "The menu closes after a copy");
		await openMenu();
		await item("复制文件名").click();
		assert.equal(await clipboard(), "Greeter.java");
		// Escape dismisses the menu without switching modes.
		await openMenu();
		await page.keyboard.press("Escape");
		await menu.waitFor({ state: "hidden" });
		assert.equal(await page.locator(".diff-preview").count(), 0);
		await openMenu();
		await item("查看 Diff").click();
		await page.locator(".diff-preview").waitFor();
		await page.screenshot({ path: `dist/preview-menu/${theme}-diff.png`, animations: "disabled" });
		// Diff state offers the way back and keeps working without the header toggle.
		await openMenu();
		await item("查看文件").click();
		await page.locator('.code-reader[data-language-status="ready"]').waitFor();
		assert.equal(await page.locator(".diff-preview").count(), 0);
		// A project without Git grays out Diff instead of hiding the entry.
		await page.evaluate(() => {
			const original = window.__TAURI_INTERNALS__.invoke.bind(window.__TAURI_INTERNALS__);
			window.__TAURI_INTERNALS__.invoke = (command, args) => command === "get_project_git_status" ? Promise.reject(new Error("fatal: not a git repository")) : original(command, args);
			window.dispatchEvent(new Event("focus"));
		});
		await page.waitForFunction(async () => {
			const { projectGitCache } = await import("/src/workbench/useProjectGitStatus.ts");
			return !projectGitCache.get("D:\\workspace\\Skiff").status;
		});
		await openMenu();
		assert.equal(await item("查看 Diff").isDisabled(), true);
		assert.match(await item("查看 Diff").getAttribute("title"), /Git/);
		await page.screenshot({ path: `dist/preview-menu/${theme}-no-git.png`, animations: "disabled" });
		await page.keyboard.press("Escape");
		await menu.waitFor({ state: "hidden" });
		assert.deepEqual(errors, []);
		await page.close();
		console.log(`${theme}: preview context menu, path/name copy, Diff round trip and non-Git state passed.`);
	}
} finally { await browser.close(); }