import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "../.playwright-cli/node_modules/playwright-core/index.mjs";

// Run the built entry with the isolated preview bridge. No desktop storage,
// real provider or dev-only language initializer is used by the application.
const origin = process.argv[2] ?? "http://localhost:1421";
const built = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const entry = built.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)[1];
const styles = [...built.matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => `<link rel="stylesheet" href="/dist${match[1]}">`).join("\n");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ locale: "en-US", viewport: { width: 1200, height: 900 } });
		const errors = [];
		page.on("pageerror", error => errors.push(error.message));
		await page.route("**/tests/preview.html?*", async route => {
			const response = await route.fetch();
			const html = (await response.text()).replace('await import("/src/main.tsx")', `await import("/dist${entry}")`).replace("</head>", `${styles}</head>`);
			await route.fulfill({ response, body: html });
		});
		await page.goto(`${origin}/tests/preview.html?fixture=new-chat&theme=${theme}&lang=en&persist=1`);
		await page.locator(".settings-trigger").click();
		const language = page.locator("#settings-language");
		assert.equal(await language.inputValue(), "en");
		await language.selectOption("zh-CN");
		await page.getByRole("heading", { name: "外观", exact: true }).waitFor();
		await language.selectOption("en");
		await page.getByRole("heading", { name: "Appearance", exact: true }).waitFor();
		await page.screenshot({ path: `features/042-bilingual-ui/screenshots/production-language-en-${theme}.png` });
		await page.goto(`${origin}/tests/preview.html?fixture=new-chat&theme=${theme}&persist=1`);
		await page.locator(".settings-trigger").click();
		assert.equal(await language.inputValue(), "en");
		await language.selectOption("system");
		assert.equal(await page.locator("html").getAttribute("lang"), "en");
		assert.deepEqual(errors, []);
		await page.close();
	}
} finally { await browser.close(); }
console.log("Production bundle: language controls, bidirectional switching, persistence and system preference passed in both themes.");
