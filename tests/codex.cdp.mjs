import assert from "node:assert/strict";
import { join } from "node:path";

export async function verifyCodex(page, fixture, artifacts) {
	const ready = () => page.waitForFunction(() => document.querySelector('[aria-label="对话引擎"]')?.value === "codex" && document.querySelector(".composer-context")?.textContent.includes("Codex · gpt-5.4") && !document.querySelector(".session-loading"), undefined, { timeout: 60000 });
	const send = async text => { await page.fill(".composer-input", text); await page.getByRole("button", { name: "发送消息", exact: true }).click(); };
	await page.getByLabel("对话引擎").selectOption("codex"); await ready();
	await send("SKIFF_ALPHA");
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("Codex 本地链路验证成功"));
	assert.ok(fixture.requests.some(request => JSON.stringify(request.input).includes("SKIFF_ALPHA")));
	await page.waitForFunction(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId)?.codexThreadId; });
	const saved = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId); });
	assert.equal(saved.engine, "codex"); assert.equal(saved.sessionFile, undefined);
	assert.equal(await page.getByLabel("对话引擎").isDisabled(), true);
	await page.reload(); await ready();
	await page.waitForFunction(() => document.querySelector(".chat")?.textContent.includes("SKIFF_ALPHA") && document.querySelector(".chat")?.textContent.includes("Codex 本地链路验证成功"));
	console.log("PASS Codex desktop send / stream / persistent resume");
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
	await page.getByLabel("对话引擎").selectOption("codex"); await ready();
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
}
