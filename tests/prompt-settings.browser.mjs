// Focused prompt preferences regression; uses the isolated mock preview origin.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { assembleSystemPrompt } from "../src/chat/systemPrompt.ts";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.SKIFF_PLAYWRIGHT_DIR ?? join(process.cwd(), ".playwright-cli/node_modules/playwright-core"));
const origin = process.argv[2] ?? "http://localhost:1421";
const output = join(process.cwd(), "dist/identity-settings");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 1100, height: 750 }, permissions: ["clipboard-read", "clipboard-write"] });
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
const dialog = page.locator(".settings-workspace");

const overview = dialog.locator(".prompt-system");
const reader = page.locator("dialog.prompt-reader");
const body = reader.locator(".prompt-reader-content");
const openReader = overview.getByRole("button", { name: "查看完整指令" });
const shareBar = overview.getByRole("group", { name: "系统提示词分段比例" });
const segments = shareBar.getByRole("img");
const rows = overview.locator(".prompt-breakdown-row");
const sorting = overview.getByRole("group", { name: "段落排序" });
const sectionNames = (items) => items.evaluateAll((nodes) => nodes.map((node) => node.dataset.section));
const modelFields = dialog.locator(".title-model-actions");
const snapshot = {
	content: "",
	sections: [
		{ name: "preamble", text: "You are a coding assistant running inside pi. Help users inspect files, run commands and modify code." },
		{ name: "tools", text: "<tools>\n- read: Read file contents.\n- edit: Make targeted changes to source files.\n- bash: Run commands in the current workspace.\n\nAdditional tools may be available.\n</tools>" },
		{ name: "rules", text: Array.from({ length: 12 }, (_, i) => [
			`# Workspace rule ${i + 1}`,
			"- Inspect existing files and usage before editing.",
			"- Preserve the original line endings and local user changes.",
			"- 修改前阅读相关实现，完成后运行与本次变更相关的验证。",
		].join("\n")).join("\n\n") },
		{ name: "docs", text: "Pi documentation\n- README.md: Setup and everyday use.\n- docs/rpc.md: Running pi as an RPC subprocess.\n- docs/extensions.md: Extension APIs and examples." },
		{ name: "addendum", text: "使用用户指定的语言回答，并报告已运行的测试。" },
		{ name: "project_context", text: "Project-specific instructions and guidelines:\n\n<project_instructions path=\"AGENTS.md\">\n" + "Use the shared style tokens and test both themes.\n".repeat(6) + "</project_instructions>" },
		{ name: "skills", text: "<available_skills>\n" + ["accessibility", "ui-review", "test-runner", "workspace-search"].map((name) => `<skill>\n  <name>${name}</name>\n  <description>Review workspace changes and summarize the result.</description>\n</skill>`).join("\n") + "\n</available_skills>" },
		{ name: "cwd", text: "D:/workspace/Skiff" },
		{ name: "extension_note", text: "." },
	],
};
const open = async () => {
	await page.keyboard.press("Control+Comma");
	await page.getByRole("navigation", { name: "设置分类" }).getByRole("button", { name: "对话", exact: true }).click();
	await overview.waitFor();
	assert.equal(await dialog.getByRole("textbox").count(), 0, "Instructions are read-only");
	await dialog.locator(".title-model-backup > summary").click();
};

try {
	for (const theme of ["light", "dark"]) {
		await page.setViewportSize({ width: 1100, height: 750 });
		await page.goto(`${origin}/tests/preview.html?fixture=archive&theme=${theme}`);
		await page.waitForFunction(() => document.querySelector(".sidebar")?.dataset.connected === "true");
		await page.evaluate((snapshot) => {
			window.promptSnapshot = snapshot;
			localStorage.setItem("skiff.titleModel.v1", JSON.stringify({ primary: { provider: "skiff-relay-r1", id: "deepseek-chat" } }));
			const invoke = window.__TAURI_INTERNALS__.invoke;
			window.__TAURI_INTERNALS__.invoke = async (command, args, ...rest) => {
				if (command === "read_system_prompt") {
					if (window.deferPrompt) await new Promise((resolve) => { window.finishPromptRead = resolve; });
					if (!window.promptSnapshot) throw new Error("模拟读取失败");
					return window.promptSnapshot;
				}
				return invoke(command, args, ...rest);
			};
		}, snapshot);
		await open();
		assert.equal(await dialog.getByRole("button", { name: "保存并重启" }).count(), 0);
		assert.equal(await overview.evaluate((node) => node.compareDocumentPosition(document.querySelector(".title-model-settings")) & Node.DOCUMENT_POSITION_FOLLOWING), 4, "Current instructions precede title settings");
		await segments.last().waitFor();
		assert.equal(await segments.count(), snapshot.sections.length);
		assert.match(await overview.locator(".prompt-card-title").innerText(), /共 9 段 · [\d,]+ 字 · 约 [\d.]+K? token/);
		assert.equal(await rows.first().getAttribute("data-section"), "rules");
		assert.deepEqual(await sectionNames(segments), await sectionNames(rows));
		assert.equal(await shareBar.evaluate((node) => node.clientHeight), 6);
		assert.equal(await overview.locator(".prompt-share-track").count(), 0);
		const barBox = await shareBar.boundingBox();
		const headingBox = await overview.locator(".prompt-card-heading").boundingBox();
		assert.equal(barBox.width, headingBox.width, "The proportion strip spans the full heading width");
		assert.ok(barBox.y >= headingBox.y + headingBox.height);
		const totalCharacters = snapshot.sections.reduce((sum, { text }) => sum + [...text].length, 0);
		for (const section of snapshot.sections) {
			const sectionSegment = shareBar.locator(`[data-section="${section.name}"]`);
			const box = await sectionSegment.boundingBox();
			assert.ok(Math.abs(box.width / barBox.width - [...section.text].length / totalCharacters) < 0.001, "Segment widths reflect actual proportions, including tiny sections");
			assert.equal(await rows.locator(`:scope[data-section="${section.name}"] .prompt-dot`).evaluate((node) => getComputedStyle(node).backgroundColor),
				await sectionSegment.evaluate((node) => getComputedStyle(node).backgroundColor));
		}
		const valueEdges = await rows.evaluateAll((nodes) => nodes.map((node) => [node.getBoundingClientRect().left, ...[".prompt-breakdown-share", ".prompt-breakdown-size"].map((selector) => node.querySelector(selector).getBoundingClientRect().right)]));
		assert.ok(valueEdges.every(([left, share, size]) => valueEdges.filter(([column]) => column === left).every(([, otherShare, otherSize]) => share === otherShare && size === otherSize)), "Numeric columns align across rows");
		assert.match(await rows.first().innerText(), /\d+\.\d%/);
		assert.match(await rows.last().innerText(), /<0\.1%/);
		const modelBoxes = await modelFields.evaluateAll((fields) => fields.map(({ offsetLeft, offsetWidth }) => [offsetLeft, offsetWidth]));
		assert.deepEqual(modelBoxes[0], modelBoxes[1]);
		assert.equal(modelBoxes[0][1], 240);
		const modelName = modelFields.first().locator(".title-model-name");
		assert.match(await modelName.textContent(), /Skiff Long Model Alias/);
		assert.equal(await modelName.evaluate((node) => node.scrollWidth > node.clientWidth && getComputedStyle(node).textOverflow === "ellipsis"), true);
		await page.screenshot({ path: join(output, `prompt-${theme}.png`), animations: "disabled" });
		console.log(`${theme}: prompt card height ${(await overview.boundingBox()).height.toFixed(1)}px at 1100 × 750`);


		const ruleSegment = shareBar.getByRole("img", { name: /行为规则 \(rules\) · [\d,]+ 字 · \d+\.\d%/ });
		const ruleRow = rows.filter({ hasText: "行为规则" });
		const smallSegment = segments.last();
		await ruleSegment.hover();
		assert.equal(await ruleRow.getAttribute("data-highlighted"), "true");
		assert.equal(await ruleSegment.getAttribute("data-dimmed"), null);
		assert.equal(await smallSegment.getAttribute("data-dimmed"), "true");
		const ruleTooltip = overview.locator(".prompt-share-overview").getByRole("tooltip", { name: /行为规则 \(rules\)/ });
		await page.waitForFunction(() => [...document.querySelectorAll(".prompt-share-overview [role=tooltip]")].some((node) => node.textContent.includes("行为规则") && getComputedStyle(node).opacity === "1"));
		assert.match(await ruleTooltip.innerText(), /[\d,]+ 字 · \d+\.\d%/);
		await ruleRow.hover();
		assert.equal(await ruleSegment.getAttribute("data-dimmed"), null);
		assert.equal(await smallSegment.getAttribute("data-dimmed"), "true");
		await sorting.getByRole("button", { name: "按顺序" }).click();
		const originalOrder = snapshot.sections.map(({ name }) => name);
		assert.deepEqual(await sectionNames(segments), originalOrder);
		assert.deepEqual(await sectionNames(rows), originalOrder);
		assert.equal(await rows.first().locator(".prompt-breakdown-number").innerText(), "1.");
		assert.equal(await rows.last().locator(".prompt-breakdown-number").innerText(), "9.");
		await sorting.getByRole("button", { name: "按顺序" }).press("ArrowLeft");
		assert.equal(await rows.first().getAttribute("data-section"), "rules");
		assert.deepEqual(await sectionNames(segments), await sectionNames(rows));
		assert.equal(await rows.locator(".prompt-breakdown-number").count(), 0);
		await ruleSegment.focus();
		assert.equal(await ruleRow.getAttribute("data-highlighted"), "true");
		await ruleSegment.press("Escape");
		assert.equal(await ruleTooltip.isHidden(), true);
		await ruleRow.click();
		assert.equal(await reader.getByRole("button", { name: "行为规则", exact: true }).getAttribute("aria-pressed"), "true");
		assert.equal(await body.textContent(), snapshot.sections.find(({ name }) => name === "rules").text);
		await reader.getByRole("button", { name: "复制行为规则" }).click();
		await reader.getByRole("status").getByText("已复制", { exact: true }).waitFor();
		const copied = await page.evaluate(() => navigator.clipboard.readText());
		assert.equal(copied.replaceAll("\r\n", "\n"), await body.textContent());
		await reader.getByRole("button", { name: "全部" }).click();
		assert.equal(await body.textContent(), assembleSystemPrompt(snapshot));
		assert.equal(await body.evaluate((node) => node.scrollHeight > node.clientHeight), true);
		assert.deepEqual(await reader.getByRole("group", { name: "筛选提示词段落" }).getByRole("button").allTextContents(), [
			"全部", "角色定位", "可用工具", "行为规则", "Skiff 文档", "附加说明", "项目上下文", "技能清单", "工作目录", "extension_note",
		]);
		await page.screenshot({ path: join(output, `prompt-reader-${theme}.png`), animations: "disabled" });
		await page.keyboard.press("Escape");
		await reader.waitFor({ state: "detached" });
		await page.waitForFunction(() => document.activeElement?.matches('.prompt-breakdown-row[data-section="rules"]'));
		await ruleRow.click();
		assert.equal(await reader.getByRole("button", { name: "行为规则", exact: true }).getAttribute("aria-pressed"), "true");
		await reader.getByRole("button", { name: "关闭" }).click();
		await openReader.click();
		assert.equal(await reader.getByRole("button", { name: "全部" }).getAttribute("aria-pressed"), "true");
		await reader.getByRole("button", { name: "关闭" }).click();

		await page.evaluate(() => {
			const [instance] = window.skiffPreview.processes.keys();
			window.skiffPreview.emit(instance, { type: "agent_start" });
		});
		// Reading instructions remains available during a running conversation.
		await page.waitForFunction(() => document.querySelectorAll(".settings-deferred").length === 2);
		await openReader.click();
		await reader.getByRole("button", { name: "关闭" }).click();
		await page.evaluate(() => {
			const [instance] = window.skiffPreview.processes.keys();
			window.skiffPreview.emit(instance, { type: "agent_end" });
			window.skiffPreview.emit(instance, { type: "agent_settled" });
		});
		await page.waitForFunction(() => document.querySelectorAll(".settings-deferred").length === 0);

		if (theme === "light") {
			await page.evaluate(() => { window.deferPrompt = true; window.promptSnapshot = undefined; });
			await overview.getByRole("button", { name: "重新读取" }).click();
			await overview.getByRole("button", { name: "正在读取…" }).waitFor();
			await page.evaluate(() => { window.deferPrompt = false; window.finishPromptRead(); });
			assert.match(await overview.getByRole("alert").innerText(), /模拟读取失败/);
			assert.equal(await openReader.isDisabled(), true);
			await page.evaluate(() => { window.promptSnapshot = { content: "", sections: [] }; });
			await overview.getByRole("button", { name: "重新读取" }).click();
			await overview.getByText("当前会话没有可显示的系统提示词段落。").waitFor();
			assert.equal(await openReader.isDisabled(), true);
			assert.equal(await shareBar.count(), 0);
			await page.evaluate(() => { window.promptSnapshot = { content: "", sections: [{ name: "cwd", text: "" }] }; });
			await overview.getByRole("button", { name: "重新读取" }).click();
			await rows.getByText("0.0%", { exact: true }).waitFor();
			assert.equal(await shareBar.count(), 0);
			assert.equal(await rows.locator(".prompt-share-track > span").count(), 0);
			await page.evaluate(() => { window.promptSnapshot = { content: "完整的原文\n下一行", sections: [] }; });
			await overview.getByRole("button", { name: "重新读取" }).click();
			await openReader.click();
			assert.equal(await body.textContent(), "完整的原文\n下一行");
			await reader.getByRole("button", { name: "关闭" }).click();
			await page.evaluate((snapshot) => { window.promptSnapshot = snapshot; }, snapshot);
		}
		await overview.getByRole("button", { name: "重新读取" }).click();
		await segments.last().waitFor();
		await page.setViewportSize({ width: 600, height: 400 });
		assert.equal(await rows.evaluateAll(([first, second]) => first.getBoundingClientRect().left === second.getBoundingClientRect().left), true);
		await openReader.click();
		assert.equal(await reader.evaluate((node) => node.scrollWidth > node.clientWidth), false);
		assert.equal(await reader.locator(".prompt-reader-filters").evaluate((node) => node.scrollWidth > node.clientWidth), false);
		assert.ok((await body.boundingBox()).height > 100);
		await page.screenshot({ path: join(output, `prompt-reader-${theme}-600.png`), animations: "disabled" });
		await page.keyboard.press("Escape");
		await reader.waitFor({ state: "detached" });
		await overview.scrollIntoViewIfNeeded();
		assert.equal(await dialog.evaluate((node) => node.scrollWidth > node.clientWidth), false);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
		await page.screenshot({ path: join(output, `prompt-${theme}-600.png`) });
	}
	assert.deepEqual(errors, []);
	console.log("PASS: segmented prompt bar, sorting, linked highlights, reader, copy, model field alignment, state handling, read-only default overview, light/dark and 600x400 layout.");
} finally {
	await browser.close();
}
