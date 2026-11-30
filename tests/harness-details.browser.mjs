import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const require = createRequire(import.meta.url);
const { chromium } = require("../.playwright-cli/node_modules/playwright-core");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
await mkdir("dist/harness-picker", { recursive: true });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, reducedMotion: "reduce" });
		const errors = []; page.on("pageerror", error => errors.push(error.message));
		for (const count of [3, 4, 8]) {
			await page.goto(`http://localhost:1421/tests/harness-details.html?theme=${theme}&count=${count}`);
			await page.getByRole("button", { name: "打开示例 Harness" }).click();
			const panel = page.getByRole("dialog", { name: "示例 Harness" });
			const search = panel.getByRole("combobox", { name: "搜索 Harness" });
			assert.equal(await search.count(), count > 3 ? 1 : 0);
			if (count === 3) {
				assert.equal(await panel.getByRole("option", { selected: true }).evaluate(el => el === document.activeElement), true);
				await page.keyboard.press("Home"); await page.keyboard.press("Enter");
				assert.equal(await page.getByLabel("当前示例").textContent(), "sample-0");
			} else {
				assert.equal(await search.evaluate(el => el === document.activeElement), true);
				await search.fill("不存在"); await panel.getByText("没有匹配的 Harness").waitFor();
				await search.fill("示例 2"); assert.equal(await panel.getByRole("option").count(), 1);
				await search.press("Enter"); assert.equal(await page.getByLabel("当前示例").textContent(), "sample-1");
				await search.fill(""); await search.press("End"); await search.press("Enter");
				assert.equal(await page.getByLabel("当前示例").textContent(), `sample-${count - 1}`);
			}
			if (count === 8) for (const [width, height] of [[1200, 900], [360, 568]]) {
				await page.setViewportSize({ width, height });
				await search.press("Home"); await search.press("End");
				const metrics = await panel.evaluate(el => {
					const r = el.getBoundingClientRect(), list = el.querySelector('[role="listbox"]'), footer = el.querySelector("footer").getBoundingClientRect();
					return { fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth, scrolls: list.scrollHeight > list.clientHeight && list.scrollTop > 0, footerFits: footer.top >= r.top && footer.bottom <= r.bottom + 1 };
				});
				assert.deepEqual(metrics, { fits: true, scrolls: true, footerFits: true });
				await page.screenshot({ path: `dist/harness-picker/long-list-${theme}-${width}.png` });
			}
			await page.keyboard.press("Escape");
		}
		for (const [width, height] of [[1200, 900], [360, 568]]) {
			await page.setViewportSize({ width, height });
			const trigger = page.getByRole("button", { name: "选择模型", exact: true });
			assert.match(await trigger.getAttribute("title"), /siliconflow\/deepseek-ai\/DeepSeek-V4\.1-Flash/);
			assert.equal(await trigger.locator(".model-trigger-name").textContent(), "DeepSeek-V4.1-Flash");
			assert.equal(await trigger.textContent(), "DeepSeek-V4.1-Flash low");
			assert.equal(await trigger.locator(".chev-caret").count(), 0);
			if (width === 1200) assert.equal(await trigger.locator(".model-trigger-name").evaluate(el => el.scrollWidth <= el.clientWidth), true, "Desktop has enough room for the short model name");
			await trigger.hover();
			const tooltip = page.getByRole("tooltip");
			assert.equal(await tooltip.evaluate(el => getComputedStyle(el).opacity), "1");
			assert.equal(await tooltip.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }), true);
			assert.equal(await page.locator(".model-trigger-thinking").evaluate(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth), true);
			await page.screenshot({ path: `dist/harness-picker/model-label-${theme}-${width}.png` });
		}
		assert.deepEqual(errors, []); await page.close(); console.log(`PASS harness details ${theme}: search threshold, long-list scroll, keyboard, full model tooltip, narrow layout`);
	}
} finally { await browser.close(); }
