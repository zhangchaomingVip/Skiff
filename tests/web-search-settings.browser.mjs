import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.SKIFF_PLAYWRIGHT_DIR || "../.playwright-cli/node_modules/playwright-core");
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const base = process.argv[2] || "http://localhost:1421";
await mkdir("dist", { recursive: true });

try {
	for (const theme of ["light", "dark"]) {
		const page = await browser.newPage({ viewport: { width: 1100, height: 820 }, reducedMotion: "reduce" });
		page.setDefaultTimeout(10000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.addInitScript(() => {
			// Mirrors the Rust backend: credentials are per engine, the self-built one
			// is configured by address, and validating never switches the selection.
			const fixture = window.webSearchFixture = { validationCalls: [], installCalls: 0, validationError: undefined, openedLinks: [] };
			const credentials = new Map();
			const engines = ["tavily", "exa", "deepseek", "custom"];
			let provider = "tavily";
			let installed = false;
			let enabled = false;
			const status = () => {
				const rows = engines.map((name) => {
					const stored = credentials.get(name);
					return {
						provider: name,
						configured: !!stored,
						keyHint: stored && name !== "custom" ? "…6d93" : undefined,
						baseUrl: name === "custom" ? stored : undefined,
					};
				});
				const active = rows.find((row) => row.provider === provider);
				return {
					provider,
					configured: !!active.configured,
					keyHint: active.keyHint,
					baseUrl: active.baseUrl,
					extensionInstalled: installed,
					enabled,
					configuredProviders: rows.filter((row) => row.configured).map((row) => row.provider),
					engines: rows,
					validated: null,
				};
			};
			// Install the mock before React mounts so status loading and verification can be counted independently.
			Object.defineProperty(window, "__TAURI_INTERNALS__", {
				configurable: true,
				set(bridge) {
					Object.defineProperty(window, "__TAURI_INTERNALS__", { value: bridge, writable: true, configurable: true });
					const invoke = bridge.invoke;
					bridge.invoke = async (command, args, ...rest) => {
						switch (command) {
							case "get_web_search_status": return status();
							case "set_web_search_provider": {
								if (!credentials.has(args.provider)) throw new Error("尚未配置，无法切换");
								provider = args.provider;
								return;
							}
							case "save_web_search_key": {
								const value = args.provider === "custom" ? args.baseUrl : args.apiKey;
								if (args.provider === "custom") {
									if (args.apiKey !== null && args.apiKey !== undefined) credentials.set("custom", args.baseUrl);
									else credentials.set("custom", args.baseUrl);
								} else {
									credentials.set(args.provider, value);
								}
								provider = args.provider;
								return;
							}
							case "clear_web_search_key": credentials.delete(args.provider); return;
							case "install_web_search_extension": fixture.installCalls++; installed = true; return true;
							case "open_url": fixture.openedLinks.push(args.url); return;
							case "validate_web_search": {
								fixture.validationCalls.push(args.provider);
												await new Promise((resolve) => { fixture.finishValidation = resolve; });
								return { provider: args.provider, ok: !fixture.validationError, message: fixture.validationError ?? `${args.provider} 验证通过` };
							}
							case "rpc_send": {
								const request = JSON.parse(args.message);
								const respond = (data) => window.skiffPreview.emit(args.instanceId, { type: "response", id: request.id, success: true, data });
								if (installed && request.type === "get_commands") { respond({ commands: [{ name: "web", source: "extension" }] }); return; }
								if (request.type === "prompt" && ["/web on", "/web off"].includes(request.message)) {
									enabled = request.message === "/web on";
									respond({ disposition: "handled" });
									return;
								}
								break;
							}
						}
						return invoke(command, args, ...rest);
					};
				},
			});
		});
		await page.goto(`${base}/tests/preview.html?theme=${theme}`, { waitUntil: "domcontentloaded" });
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		const open = async () => {
			if (!await page.locator(".web-search-settings").isVisible()) {
				await page.locator(".settings-trigger").click();
				await page.getByRole("button", { name: "联网与浏览器", exact: true }).click();
			}
		};
		await open();

		const settings = page.locator(".web-search-settings");
		const list = settings.getByRole("radiogroup", { name: "搜索引擎" });
		const rows = list.getByRole("radio");
		const key = settings.locator("#web-search-key");
		const address = settings.locator("#web-search-base");
		const enable = settings.getByRole("button", { name: "保存并启用", exact: true });
		const cancel = settings.getByRole("button", { name: "取消", exact: true });
		const test = settings.getByRole("button", { name: "测试已保存的 Key", exact: true });
		const clear = settings.locator(".web-search-key-field").getByRole("button", { name: "清除已保存的 Key" });
		const toggle = settings.getByRole("checkbox", { name: "联网搜索" });
		const chip = settings.locator(".web-search-chip");
		const install = settings.getByRole("button", { name: "安装扩展", exact: true });
		const detail = settings.locator(".web-search-engine-detail");
		const validated = () => page.evaluate(() => window.webSearchFixture.validationCalls);
		const finishValidation = () => page.evaluate(() => window.webSearchFixture.finishValidation());
		const rowText = async (index) => (await rows.nth(index).innerText()).replace(/\s+/g, " ");

		await install.waitFor();
		assert.equal(await chip.innerText(), "扩展未安装");
		assert.equal(await chip.getAttribute("data-state"), "missing");
		assert.equal(await toggle.isChecked(), false);
		assert.equal(await rows.count(), 0, "the switch owns the section: engines stay folded while it is off");
		assert.equal(await settings.locator(".web-search-engines").count(), 0);
		assert.equal(await detail.count(), 0, "no credential form is open until a row is chosen");
		assert.deepEqual(await validated(), []);
		await page.screenshot({ path: `dist/web-search-collapsed-${theme}.png` });

		// Turning the search on reveals the engines; an unconfigured section is the one
		// case that still says something next to the switch.
		await install.click();
		await page.waitForFunction(() => window.webSearchFixture.installCalls === 1);
		await open();
		assert.equal(await settings.getByRole("button", { name: "安装扩展", exact: true }).count(), 0);
		await toggle.check();
		await rows.first().waitFor();
		assert.equal(await toggle.isChecked(), true);
		assert.equal(await chip.innerText(), "未配置 Key", "the header only speaks up while something is off");
		assert.equal(await rows.count(), 4, "one row per engine");
		assert.equal(await rows.nth(0).getAttribute("aria-checked"), "true", "tavily is the default engine");
		assert.equal(await rowText(0), "Tavily 未配置 API Key api.tavily.com");
		assert.equal(await rowText(1), "Exa 未配置 API Key api.exa.ai");
		assert.equal(await rowText(2), "DeepSeek 未配置 API Key api.deepseek.com");
		assert.equal(await rowText(3), "自建 未配置接口地址");
		assert.equal(await settings.locator('.web-search-engine-select[data-state=pending]').count(), 4, "unconfigured rows read as pending");
		assert.equal(await rows.nth(0).locator(".settings-radio").count(), 1, "every row selects through a radio, not a checkbox check");
		assert.equal(await settings.locator(".web-search-engine[data-selected]").count(), 1, "only the engine in use is marked selected");
		assert.equal(await settings.locator(".web-search-engine[data-selected]").getAttribute("data-selected"), "true");

		// One grouped container: the master switch, the diagnosis and the engine list
		// share a frame, and the engines are inset rows split by a hairline instead of
		// a stack of cards with their own borders.
		const grouped = await settings.evaluate((node) => {
			const group = node.querySelector(".settings-group");
			const list = node.querySelector(".web-search-engines");
			const cards = [...node.querySelectorAll(".web-search-engine")];
			const style = (element) => getComputedStyle(element);
			return {
				insideGroup: !!group && group.contains(list),
				switchInGroup: !!group && !!group.querySelector("#web-search-enabled"),
				listTop: style(list).borderTopWidth,
				firstRowTop: style(cards[0]).borderTopWidth,
				firstRowRadius: style(cards[0]).borderTopLeftRadius,
				secondRowTop: style(cards[1]).borderTopWidth,
				secondRowColor: style(cards[1]).borderTopColor,
				selectedFill: style(node.querySelector(".web-search-engine[data-selected]")).backgroundColor,
				idleFill: style(cards[1]).backgroundColor,
			};
		});
		assert.equal(grouped.insideGroup, true, "the engine list lives inside the search group");
		assert.equal(grouped.switchInGroup, true, "the parent switch and its children share one container");
		assert.equal(grouped.firstRowTop, "0px", "an engine row draws no frame of its own");
		assert.equal(grouped.firstRowRadius, "0px", "inset rows do not nest a second radius inside the group");
		assert.equal(grouped.secondRowTop, "1px", "siblings are separated by a hairline divider");
		assert.notEqual(grouped.selectedFill, grouped.idleFill, "the selected row carries a tint the idle rows do not");
		// One line, three columns: name, credential and host sit on the same x in every
		// row, so the list can be compared at a glance.
		const columns = await settings.evaluate((node) => {
			const cells = [...node.querySelectorAll(".web-search-engine")].map((row) => {
				const box = (selector) => { const cell = row.querySelector(selector); return cell ? Math.round(cell.getBoundingClientRect().x) : null; };
				return { height: row.clientHeight, name: box(".web-search-engine-name"), credential: box(".web-search-engine-credential"), host: box(".web-search-engine-host") };
			});
			return { cells, heights: [...new Set(cells.map((cell) => cell.height))], names: [...new Set(cells.map((cell) => cell.name))], credentials: [...new Set(cells.map((cell) => cell.credential))] };
		});
		assert.equal(columns.heights.length, 1, "one line per engine, so every row is the same height");
		assert.equal(columns.names.length, 1, "names share a column");
		assert.equal(columns.credentials.length, 1, "credentials share a column");
		assert.equal(await settings.locator(".web-search-engine-tagline").count(), 0, "no descriptor text on the rows");
		await settings.locator(".web-search-engine").nth(2).hover();
		const hovered = await settings.locator(".web-search-engine").nth(2).evaluate((node) => ({ fill: getComputedStyle(node).backgroundColor, border: getComputedStyle(node).borderTopWidth }));
		assert.notEqual(hovered.fill, grouped.idleFill, "hover is a wash inside the container, not a border");
		assert.equal(hovered.border, "1px", "hover leaves the divider alone");
		await page.mouse.move(0, 0);
		await page.screenshot({ path: `dist/web-search-setup-${theme}.png` });

		// A row without credentials opens its form instead of switching: there is nothing to join yet.
		await rows.nth(1).click();
		await detail.waitFor();
		assert.equal(await rows.nth(0).getAttribute("aria-checked"), "true", "an unconfigured row does not switch the engine");
		const keyLink = settings.getByRole("link", { name: "获取 Key（含免费额度）↗" });
		assert.equal(await keyLink.getAttribute("href"), "https://dashboard.exa.ai/api-keys");
		const before = page.url();
		await keyLink.click();
		await page.waitForFunction(() => window.webSearchFixture.openedLinks.length === 1);
		assert.deepEqual(await page.evaluate(() => window.webSearchFixture.openedLinks), ["https://dashboard.exa.ai/api-keys"], "the console link goes to the system browser, not a webview");
		assert.equal(page.url(), before, "clicking the link must not navigate the app window");
		assert.equal(await key.getAttribute("placeholder"), "exa-…");
		assert.equal(await enable.count(), 1, "a first save also activates the engine");
		assert.equal(await address.count(), 0);
		assert.deepEqual(await validated(), [], "opening a form never spends a check");

		await key.fill("exa-placeholder-for-tests");
		await enable.click();
		await settings.getByRole("button", { name: "保存中…", exact: true }).waitFor();
		assert.deepEqual(await validated(), ["exa"], "saving checks exactly one engine");
		await finishValidation();
		await rows.nth(1).filter({ hasText: "验证通过" }).waitFor();
		assert.equal(await rows.nth(1).getAttribute("aria-checked"), "true", "saving activates the saved engine");
		assert.equal(await rowText(1), "Exa Key …6d93 api.exa.ai 验证通过");
		assert.equal(await key.inputValue(), "•".repeat(12) + "6d93", "a saved key only ever shows its tail");

		assert.equal(await toggle.isChecked(), true, "the switch stays on while the engine is usable");
		assert.equal(await chip.count(), 0, "a running search says nothing next to its switch");

		// Another unconfigured row opens its own form in place.
		await rows.nth(0).click();
		await detail.waitFor();
		assert.equal(await detail.count(), 1, "only one detail is open at a time");
		assert.equal(await rows.nth(1).getAttribute("aria-checked"), "true", "an unconfigured row does not steal the selection");
		assert.equal(await key.getAttribute("placeholder"), "tvly-…", "the open form belongs to the row that was tapped");
		await key.fill("tvly-placeholder-for-tests");
		await enable.click();
		await page.waitForFunction(() => window.webSearchFixture.validationCalls.length === 2);
		await finishValidation();
		await rows.nth(0).filter({ hasText: "验证通过" }).waitFor();
		assert.equal(await rows.nth(1).filter({ hasText: "验证通过" }).count(), 1, "the other engine keeps its own state");

		await rows.nth(1).click();
		await rows.nth(1).filter({ hasText: "Key …6d93" }).waitFor();
		assert.equal(await rows.nth(1).getAttribute("aria-checked"), "true", "a configured row switches on click");
		assert.deepEqual(await validated(), ["exa", "tavily"], "switching never validates");

		// The chevron affordance opens the detail of the active engine without re-saving.
		await settings.getByRole("button", { name: "Exa 设置" }).click();
		await test.waitFor();
		assert.equal(await clear.count(), 1);
		await page.evaluate(() => { window.webSearchFixture.validationError = "API Key 无效"; });
		await test.click();
		await settings.locator('button[aria-busy="true"]').getByText("测试中…", { exact: true }).waitFor();
		await finishValidation();
		await settings.getByText("✗ API Key 无效", { exact: true }).waitFor();
		assert.equal(await rows.nth(1).filter({ hasText: "验证失败" }).count(), 1);
		await page.evaluate(() => { window.webSearchFixture.validationError = undefined; });

		// The self-built engine is configured by address; the key stays optional.
		await rows.nth(3).click();
		await address.waitFor();
		assert.equal(await key.getAttribute("placeholder"), "可选，反向代理要求时填写");
		assert.equal(await enable.isDisabled(), true, "an address is required before the row can be saved");
		await address.fill("http://127.0.0.1:8080");
		assert.equal(await enable.isEnabled(), true);
		await enable.click();
		await page.waitForFunction(() => window.webSearchFixture.validationCalls.length === 4);
		await finishValidation();
		await rows.nth(3).filter({ hasText: "http://127.0.0.1:8080" }).waitFor();
		assert.equal(await rows.nth(3).getAttribute("aria-checked"), "true");
		assert.equal(await toggle.isChecked(), true, "the master switch follows the setting, not the row");
		await page.screenshot({ path: `dist/web-search-settings-${theme}.png` });

		assert.equal(await clear.count(), 0, "an address-only engine has no key to clear");
		await settings.getByRole("button", { name: "清除配置", exact: true }).click();
		await rows.nth(3).filter({ hasText: "未配置接口地址" }).waitFor();
		assert.equal(await rowText(3), "自建 未配置接口地址");
		assert.equal(await toggle.isChecked(), true, "clearing a key leaves the switch where the user put it");
		assert.equal(await chip.innerText(), "未配置 Key", "and the header explains why nothing runs");
		assert.equal(await settings.locator(".web-search-message").count(), 0);

		await page.setViewportSize({ width: 600, height: 400 });
		await rows.nth(2).click();
		await detail.waitFor();
		await page.screenshot({ path: `dist/web-search-narrow-${theme}.png` });
		assert.equal(await settings.locator(".web-search-engine-host").first().evaluate((node) => getComputedStyle(node).display), "none", "the host column folds away when the window is narrow");
		assert.equal(await settings.evaluate((node) => node.scrollWidth > node.clientWidth), false);
		assert.deepEqual(errors, [], `${theme}: no browser errors`);
		console.log(`PASS ${theme}: engine list, per-engine checks, address-only engine, collapse and overflow`);
		await page.close();
	}
} finally {
	await browser.close();
}
