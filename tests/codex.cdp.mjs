import assert from "node:assert/strict";
import { join } from "node:path";
import { launchCodex } from "./codex.fixture.mjs";

export async function verifyCodex(page, fixture, artifacts) {
	const statistics = () => page.evaluate(async () => {
		const workspace = JSON.parse(localStorage.getItem("skiff.workspace.v1"));
		return window.__TAURI_INTERNALS__.invoke("read_session_statistics", { targets: [], codexTargets: workspace.chats.filter(c => c.engine === "codex" && c.codexThreadId).map(c => ({ chatId: c.id, threadId: c.codexThreadId })) });
	});
	const ready = () => page.waitForFunction(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId)?.engine === "codex" && document.querySelector(".model-trigger")?.getAttribute("aria-busy") === "false" && !document.querySelector(".session-loading"); }, undefined, { timeout: 60000 });
	const send = async text => { await page.fill(".composer-input", text); await page.getByRole("button", { name: "发送消息", exact: true }).click(); };
	const chooseCodex = async () => {
		await page.getByRole("button", { name: "选择 Harness", exact: true }).click();
		await page.getByRole("option", { name: "选择 Codex Harness", exact: true }).click();
		await ready();
		await page.getByRole("button", { name: "选择模型", exact: true }).click();
		await page.getByRole("option", { name: "选择 skiff_mock gpt-5.4", exact: true }).click();
		await ready(); await page.keyboard.press("Escape");
		// This isolated fixture has no Windows sandbox installation; choose its test mode explicitly.
		await page.getByRole("button", { name: "Codex 权限", exact: true }).click();
		await page.getByRole("button", { name: "选择完全访问", exact: true }).click();
		await page.getByRole("dialog", { name: "启用完全访问？", exact: true }).getByRole("button", { name: "启用完全访问", exact: true }).click();
		await page.waitForFunction(() => document.querySelector('[aria-label="Codex 权限"]')?.textContent === "完全访问");
	};
	await ready();
	assert.equal(await page.getByRole("button", { name: "选择 Harness", exact: true }).count(), 1);
	const status = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("harness_status", { engine: "codex", path: null }));
	assert.match(status.version, /codex/); assert.ok(status.path);
	const piStatus = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("harness_status", { engine: "pi", path: null }));
	assert.ok(piStatus.version); assert.ok(piStatus.path);
	await send("SKIFF_ALPHA");
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("Codex 本地链路验证成功"));
	assert.ok(fixture.requests.some(request => JSON.stringify(request.input).includes("SKIFF_ALPHA")));
	await page.waitForFunction(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId)?.codexThreadId; });
	const saved = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId); });
	assert.equal(saved.engine, "codex"); assert.equal(saved.sessionFile, undefined);
	assert.equal(saved.harnessLocked, true);
	assert.equal(await page.getByRole("button", { name: "选择 Harness", exact: true }).count(), 0);
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'));
	const firstUsage = (await statistics()).codexTurns;
	assert.equal(firstUsage.length, 1); assert.equal(firstUsage[0].threadId, saved.codexThreadId);
	assert.deepEqual(firstUsage[0].usage, { input: 40, output: 12, cacheRead: 0, cacheWrite: 0 });
	assert.equal(firstUsage[0].complete, true); assert.equal(firstUsage[0].status, "stop");
	assert.equal(await page.getByLabel("对话引擎", { exact: true }).count(), 0);
	await page.reload(); await ready();
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("SKIFF_ALPHA") && document.querySelector(".chat")?.textContent.includes("Codex 本地链路验证成功"));
	console.log("PASS Codex desktop send / stream / persistent resume");
	assert.deepEqual((await statistics()).codexTurns, firstUsage, "Resume does not backfill or duplicate usage");
	await page.getByRole("button", { name: "选择模型", exact: true }).click();
	const picker = page.getByRole("dialog", { name: "选择模型与推理强度", exact: true });
	await page.waitForFunction(() => document.querySelectorAll('.model-quick-popover [role="option"]').length > 1);
	const alternative = picker.getByRole("option", { selected: false }).first();
	const modelId = (await alternative.getAttribute("aria-label")).replace(/^选择 skiff_mock /, "");
	await alternative.click();
	await picker.getByRole("radio", { name: "high", exact: true }).click();
	await page.keyboard.press("Escape");
	await send("SKIFF_MODEL_EFFORT");
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	assert.equal(fixture.requests.at(-1).model, modelId);
	assert.equal(fixture.requests.at(-1).reasoning?.effort, "high");
	await page.reload(); await ready();
	const restored = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(chat => chat.id === w.activeId).codexSelection; });
	assert.equal(restored.model, modelId); assert.equal(restored.effort, "high");
	console.log("PASS Codex desktop model / effort / restored selection reaches real provider request");
	await send("SKIFF_APPROVAL");
	const approval = page.getByRole("dialog", { name: "Codex 请求执行命令" });
	await approval.waitFor({ timeout: 60000 });
	assert.ok((await approval.innerText()).includes("SKIFF_TOOL_OK"));
	await approval.getByRole("button", { name: "提交", exact: true }).click();
	await approval.waitFor({ state: "hidden" });
	await page.waitForFunction(() => document.querySelectorAll(".chat .assistant").length > 0 || !document.querySelector('[aria-label="停止生成"]'));
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	assert.ok(fixture.requests.some(request => request.input?.some(item => item.type === "function_call_output" && String(item.output).includes("SKIFF_TOOL_OK"))));
	console.log("PASS Codex desktop approval / command execution");
	await send("SKIFF_WAIT_STEER_CDP");
	const steerDeadline = Date.now() + 10000;
	while (!fixture.requests.some(request => JSON.stringify(request.input).includes("SKIFF_WAIT_STEER_CDP"))) { if (Date.now() > steerDeadline) throw new Error("Missing steer fixture request"); await new Promise(resolve => setTimeout(resolve, 20)); }
	await page.fill(".composer-input", "SKIFF_STEER_CDP 补充要求");
	assert.equal(await page.getByRole("button", { name: "停止生成", exact: true }).isVisible(), true);
	await page.getByRole("button", { name: "插话", exact: true }).click();
	await page.waitForFunction(() => document.querySelector(".composer-input").value === "");
	fixture.releaseWaits();
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	assert.ok(fixture.requests.some(request => JSON.stringify(request.input).includes("SKIFF_STEER_CDP 补充要求")));
	await page.reload(); await ready();
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("SKIFF_STEER_CDP 补充要求"));
	const steerTurns = await page.evaluate(() => ["SKIFF_WAIT_STEER_CDP", "SKIFF_STEER_CDP 补充要求"].map(text => [...document.querySelectorAll("[data-message-id]")].find(node => node.textContent.includes(text))?.getAttribute("data-message-id")?.split(":")[1]));
	assert.ok(steerTurns[0]); assert.equal(steerTurns[0], steerTurns[1]);
	console.log("PASS Codex desktop steer / no extra turn / restored steered input");
	await send("SKIFF_WAIT");
	await page.getByRole("button", { name: "停止生成", exact: true }).waitFor();
	await page.keyboard.press("Control+n");
	await chooseCodex();
	await send("SKIFF_BETA");
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("Codex 本地链路验证成功"));
	assert.ok(!(await page.locator(".chat").innerText()).includes("SKIFF_ALPHA"));
	await page.locator(".chat-row").filter({ hasText: "SKIFF_ALPHA" }).first().click();
	await page.getByRole("button", { name: "停止生成", exact: true }).click();
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	await send("SKIFF_AFTER_STOP");
	await page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	console.log("PASS Codex desktop parallel isolation / stop / next turn");
	for (const theme of ["light", "dark"]) {
		await page.evaluate(theme => window.dispatchEvent(new CustomEvent("skiff:theme-request", { detail: theme })), theme);
		await page.screenshot({ path: join(artifacts, `codex-${theme}.png`) });
	}
	await page.getByRole("button", { name: "搜索项目与对话", exact: true }).click();
	const search = page.getByPlaceholder("搜索项目与对话", { exact: true });
	await search.fill("SKIFF_ALPHA");
	await page.waitForFunction(() => document.querySelectorAll(".body-search-match").length > 0, undefined, { timeout: 60000 });
	await page.waitForFunction(() => !document.querySelector(".sidebar-search-results")?.textContent.includes("正在搜索"));
	assert.ok(!(await page.locator(".sidebar-search-results").innerText()).includes("无法读取"));
	await search.fill("");
	console.log("PASS Codex desktop history search / themes");
	const recorded = (await statistics()).codexTurns;
	assert.ok(recorded.length >= 6);
	assert.equal(new Set(recorded.map(row => `${row.threadId}:${row.turnId}`)).size, recorded.length);
	assert.equal(recorded.filter(row => row.turnId === steerTurns[0]).length, 1, "Steering stays in one statistical turn");
	assert.ok(recorded.some(row => row.status === "aborted"));
	assert.ok(recorded.some(row => row.model === modelId));
	// A real, independent CLI resumes this same thread using the isolated home.
	// Neither its usage nor later thread/resume history belongs in Skiff's ledger.
	const ownChat = page.locator(".chat-row").filter({ hasText: "SKIFF_ALPHA" }).first();
	await ownChat.hover(); await ownChat.getByRole("button", { name: /^归档对话 / }).click();
	await page.waitForFunction(id => JSON.parse(localStorage.getItem("skiff.workspace.v1")).chats.find(c => c.id === id)?.archivedAt, saved.id);
	const outside = launchCodex(fixture);
	try {
		await outside.initialize();
		const deadline = Date.now() + 10000;
		while (true) {
			try { await outside.request("thread/resume", { threadId: saved.codexThreadId }); break; }
			catch (error) { if (!String(error).includes("active writer") || Date.now() > deadline) throw error; await new Promise(resolve => setTimeout(resolve, 100)); }
		}
		const response = await outside.request("turn/start", { threadId: saved.codexThreadId, input: [{ type: "text", text: "SKIFF_OUTSIDE_USAGE" }] });
		await outside.wait("turn/completed", event => event.params.turn.id === response.turn.id);
	} finally { await outside.stop(); }
	assert.deepEqual((await statistics()).codexTurns, recorded);
	await page.keyboard.press("Control+Comma");
	await page.getByRole("button", { name: "已归档对话", exact: true }).click();
	await page.locator(".archive-session-row").filter({ hasText: "SKIFF_ALPHA" }).getByRole("button", { name: "恢复", exact: true }).click();
	await page.locator(".settings-workspace").waitFor({ state: "hidden" });
	await ready();
	await page.reload(); await ready();
	assert.deepEqual((await statistics()).codexTurns, recorded);
	await send("SKIFF_OWN_AFTER_EXTERNAL");
	await page.waitForFunction(async recordedIds => {
		const workspace = JSON.parse(localStorage.getItem("skiff.workspace.v1"));
		const stats = await window.__TAURI_INTERNALS__.invoke("read_session_statistics", { targets: [], codexTargets: workspace.chats.filter(c => c.engine === "codex" && c.codexThreadId).map(c => ({ chatId: c.id, threadId: c.codexThreadId })) });
		const added = stats.codexTurns.filter(row => !recordedIds.includes(row.turnId));
		return added.length === 1 && added[0].status === "stop";
	}, recorded.map(row => row.turnId), { timeout: 60000 });
	const after = (await statistics()).codexTurns;
	const added = after.filter(row => !recorded.some(old => old.turnId === row.turnId));
	assert.equal(added.length, 1);
	assert.deepEqual(added[0].usage, { input: 40, output: 12, cacheRead: 0, cacheWrite: 0 });
	await page.keyboard.press("Control+Comma");
	await page.getByRole("button", { name: "对话统计", exact: true }).click();
	await page.getByRole("region", { name: "对话统计", exact: true }).getByText("未定价", { exact: true }).first().waitFor();
	for (const theme of ["light", "dark"]) {
		await page.evaluate(theme => window.dispatchEvent(new CustomEvent("skiff:theme-request", { detail: theme })), theme);
		await page.screenshot({ path: join(artifacts, `codex-statistics-${theme}.png`) });
	}
	console.log("PASS Codex usage persistence / deduplication / steer / external same-thread exclusion / no history backfill / statistics UI");
}
