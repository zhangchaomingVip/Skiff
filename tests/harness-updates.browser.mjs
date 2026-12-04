import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("../.playwright-cli/node_modules/playwright-core");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
		const errors = [];
		page.on("pageerror", error => errors.push(String(error)));
		await page.goto(`http://localhost:1421/tests/preview.html?theme=${theme}`);
		const open = async () => { await page.locator(".settings-trigger").click(); await page.getByRole("button", { name: "应用", exact: true }).click(); };
		await open();
		const list = page.getByRole("list", { name: "应用列表" });
		const claude = list.getByRole("listitem", { name: "Claude 引擎", exact: true });
		await claude.getByText("↑ 2.1.334", { exact: true }).waitFor();
		assert.equal(await claude.getByText("2.1.332", { exact: true }).count(), 1);
		assert.equal((await claude.innerText()).includes("(Claude Code)"), false);
		assert.equal(await page.getByRole("columnheader").count(), 0, "the settings-group list has no column headers");
		assert.equal(await list.getByRole("listitem", { name: "Pi 引擎", exact: true }).locator(".harness-new-version").count(), 0);
		await list.getByRole("listitem", { name: "Codex 引擎", exact: true }).getByText("↑ 0.164.0", { exact: true }).waitFor();
		await claude.getByRole("switch").click();
		await claude.getByRole("switch").click();
		assert.equal(await page.locator(".harness-settings > .settings-deferred").count(), 0);
		// One grouped list: rows share a height whatever their version state, the grips
		// form a single gutter, and upgrade/switch keep one trailing column each.
		const geometry = await page.evaluate(() => {
			const rows = [...document.querySelectorAll(".harness-list > .harness-row")];
			const box = (node) => { const rect = node.getBoundingClientRect(); return { x: Math.round(rect.x), w: Math.round(rect.width), h: Math.round(rect.height) }; };
			return {
				count: rows.length,
				// clientHeight ignores the hairline divider, so rows stay comparable.
				heights: [...new Set(rows.map((row) => row.clientHeight))],
				upgrades: [...new Set(rows.map((row) => box(row.querySelector(".harness-upgrade-content .ui-button")).x))],
				toggles: [...new Set(rows.map((row) => box(row.querySelector(".harness-toggle")).x))],
				handles: [...new Set(rows.map((row) => box(row.querySelector(".harness-drag-handle")).x))],
				versionInName: rows.every((row) => !!row.querySelector(".harness-meta .settings-badge")),
				listGap: getComputedStyle(document.querySelector(".harness-list")).rowGap,
			};
		});
		assert.equal(geometry.count, 3);
		assert.deepEqual(geometry.heights.length, 1, "the version badge keeps every row exactly one height");
		assert.deepEqual(geometry.upgrades.length, 1, "the upgrade button holds one trailing column");
		assert.deepEqual(geometry.toggles.length, 1, "so does the switch");
		assert.deepEqual(geometry.handles.length, 1, "the grips line up as one continuous gutter");
		assert.equal(geometry.versionInName, true, "the version is a tag on the info line, not a separate column");
		await page.screenshot({ path: `dist/harness-updates-${theme}.png` });
		for (const width of [600, 360]) {
			await page.setViewportSize({ width, height: 800 });
			// React moves navigation out of the sidebar after the viewport resize.
			await page.waitForFunction(() => !document.querySelector(".settings-sidebar") && [...document.querySelectorAll(".harness-row")].every(row => row.getBoundingClientRect().height < 80));
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
			assert.ok((await claude.boundingBox()).height < 80);
		}
		await page.setViewportSize({ width: 1200, height: 800 });
		await page.evaluate(() => { window.skiffPreview.harnessUpdates.failUpgrade = true; });
		await claude.getByRole("button", { name: "升级", exact: true }).click();
		await page.getByRole("alert").filter({ hasText: "Claude升级失败" }).waitFor();
		assert.equal(await claude.locator(".harness-new-version").count(), 1, "Failed upgrades keep the update hint");
		await page.evaluate(() => { window.skiffPreview.harnessUpdates.failUpgrade = false; });
		await claude.getByRole("button", { name: "升级", exact: true }).click();
		await claude.getByText("2.1.334", { exact: true }).waitFor();
		assert.equal(await claude.locator(".harness-new-version").count(), 0, "Successful upgrades refresh the installed version");
		await page.getByRole("button", { name: "返回工作区", exact: true }).click();
		await page.evaluate(() => { window.skiffPreview.harnessUpdates.fail = true; });
		await open();
		await claude.getByText("2.1.334", { exact: true }).waitFor();
		assert.equal(await page.locator(".harness-new-version").count(), 0, "Offline checks never invent newer versions");
		assert.deepEqual(errors, []);
		console.log(`PASS application updates ${theme}: version hints, compact layout, toggles, upgrade success/failure, offline detection`);
		await page.close();
	}
} finally { await browser.close(); }
