import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(join(process.cwd(), ".playwright-cli/node_modules/playwright-core"));
const origin = process.argv[2] ?? "http://localhost:1421";
const output = join(process.cwd(), "dist/browser-settings");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
		const errors = [];
		page.on("pageerror", (error) => errors.push(String(error)));
		await page.goto(`${origin}/tests/preview.html?theme=${theme}`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		const open = async () => {
			await page.keyboard.press("Control+Comma");
			await page.getByRole("button", { name: "联网与浏览器", exact: true }).click();
			await page.locator("#browser-enabled").waitFor();
		};
		await open();
		assert.equal(await page.locator(".settings-subpages").count(), 0, "Web search and browser share one page without sub-tabs");
		await page.locator("#web-search-enabled").waitFor();
		await page.getByText("浏览器已就绪", { exact: true }).waitFor();
		assert.equal(await page.locator("#browser-cli-path").isVisible(), false, "Healthy browser hides advanced configuration");
		assert.equal(await page.locator(".browser-settings .settings-disclosure > summary .process-disclosure-status").textContent(), "依赖正常 · agent-browser 0.41.2", "The collapsed summary answers whether dependencies are healthy");
		await page.locator(".browser-settings .settings-disclosure > summary").click();
		await page.locator("#browser-cli-path").waitFor();
		assert.equal(await page.locator(".browser-settings-path").textContent(), "C:/mock/agent-browser.exe");
		assert.equal(await page.locator("#browser-cli-path").inputValue(), "", "Automatic discovery is not a manual override");
		assert.equal(await page.getByRole("button", { name: "恢复自动", exact: true }).count(), 0);
		await page.locator(".browser-settings .settings-disclosure > summary").click();
		assert.equal(await page.locator("#browser-enabled").isChecked(), false);
		await page.locator("#browser-enabled").focus();
		await page.keyboard.press("Space");
		await page.locator(".settings-workspace").waitFor({ state: "detached" });
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		await open();
		assert.equal(await page.locator("#browser-enabled").isChecked(), true);
		// A custom path: the source badge flips, the action reports a result, and a
		// relative path is refused before it can reach the native side.
		await page.locator(".browser-settings .settings-disclosure > summary").click();
		const cli = page.getByRole("textbox", { name: "agent-browser 路径", exact: true });
		await cli.fill("tools\\agent-browser.exe");
		assert.equal(await cli.getAttribute("aria-invalid"), "true");
		assert.equal(await page.getByRole("button", { name: "保存路径", exact: true }).isDisabled(), true);
		assert.match(await page.locator("#browser-cli-path-error").textContent(), /绝对路径/);
		await cli.fill("C:/test/agent-browser.exe");
		await page.getByRole("button", { name: "保存路径", exact: true }).click();
		await page.waitForFunction(() => window.skiffPreview.browser.calls.some((call) => call.command === "browser_configure" && call.args.settings.cliPath === "C:/test/agent-browser.exe"));
		await page.getByText("已保存自定义路径 · 浏览器已就绪", { exact: true }).waitFor();
		assert.equal(await page.locator(".browser-path-heading .settings-badge").textContent(), "自定义");
		await page.getByRole("button", { name: "恢复自动", exact: true }).click();
		await page.getByText("已恢复自动查找 · 浏览器已就绪", { exact: true }).waitFor();
		assert.equal(await page.locator(".browser-path-heading .settings-badge").textContent(), "自动查找");
		await page.locator(".browser-settings .settings-disclosure > summary").click();
		await page.screenshot({ path: join(output, `${theme}.png`) });
		await page.setViewportSize({ width: 600, height: 400 });
		assert.equal(await page.locator(".settings-workspace").evaluate((el) => el.scrollWidth > el.clientWidth), false);
		await page.screenshot({ path: join(output, `${theme}-narrow.png`) });
		assert.deepEqual(errors, []);
		await page.evaluate(() => window.skiffPreview.browser.setReady(false));
		await page.getByRole("button", { name: "外观", exact: true }).click();
		await page.getByRole("button", { name: "联网与浏览器", exact: true }).click();
		await page.getByText("安装依赖", { exact: true }).waitFor();
		assert.equal(await page.locator(".browser-settings details").getAttribute("open"), "", "Missing dependencies expose repair instructions");
		assert.equal(await page.locator(".browser-settings .settings-disclosure > summary .process-disclosure-status").textContent(), "依赖未就绪");
		await page.close();
	}
	console.log("PASS browser settings: both themes, keyboard toggle, reconnect persistence, path override and 600x400 layout");
} finally { await browser.close(); }
