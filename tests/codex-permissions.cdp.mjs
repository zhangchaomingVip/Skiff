import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function verifyCodexPermissions(page, fixture, artifacts) {
	const config = await readFile(join(fixture.home, "config.toml"), "utf8");
	const trigger = page.getByRole("button", { name: "Codex 权限", exact: true });
	const panel = page.getByRole("dialog", { name: "Codex 权限设置", exact: true });
	const confirmation = page.getByRole("dialog", { name: "启用完全访问？", exact: true });
	const ready = () => page.waitForFunction(() => document.querySelector('[aria-label="Codex 权限"]')?.getAttribute("aria-busy") === "false" && !document.querySelector(".session-loading") && !document.querySelector('[aria-label="停止生成"]'), undefined, { timeout: 60000 });
	const waitMode = mode => page.waitForFunction(mode => { const w = JSON.parse(localStorage.getItem("skiff.workspace.v1")); return w.chats.find(c => c.id === w.activeId)?.codexPermissionMode === mode && document.querySelector('[aria-label="Codex 权限"]')?.getAttribute("aria-busy") === "false"; }, mode, { timeout: 60000 });
	await ready(); assert.equal(await trigger.textContent(), "沿用配置");
	await trigger.click(); await panel.getByText("沿用 Codex 配置：只读", { exact: true }).waitFor();
	await panel.getByRole("button", { name: "选择完全访问" }).click(); await confirmation.getByRole("button", { name: "取消", exact: true }).click();
	assert.equal(await trigger.textContent(), "沿用配置");
	await trigger.click(); await panel.getByRole("button", { name: "选择完全访问" }).click(); await confirmation.getByRole("button", { name: "启用完全访问", exact: true }).click();
	await waitMode("full"); assert.equal(await trigger.textContent(), "完全访问");
	await page.fill(".composer-input", "SKIFF_PERMISSIONS_CDP"); await page.getByRole("button", { name: "发送消息", exact: true }).click();
	await page.getByText("Codex 本地链路验证成功。", { exact: true }).waitFor({ timeout: 60000 }); await ready();
	assert.ok(fixture.requests.some(request => JSON.stringify(request.input).includes("SKIFF_PERMISSIONS_CDP")));
	await page.reload(); await ready(); assert.equal(await trigger.textContent(), "完全访问");
	await trigger.click(); await panel.getByRole("button", { name: "选择请求批准" }).click(); await waitMode("ask");
	assert.equal(await trigger.textContent(), "请求批准");
	await page.fill(".composer-input", "权限待确认时保持草稿");
	const sandboxUnavailable = await page.locator(".composer-permission-notice").count();
	if (sandboxUnavailable) assert.equal(await page.getByRole("button", { name: "发送消息", exact: true }).isDisabled(), true);
	await trigger.click();
	for (const theme of ["light", "dark"]) {
		await page.evaluate(theme => window.dispatchEvent(new CustomEvent("skiff:theme-request", { detail: theme })), theme);
		await page.screenshot({ path: join(artifacts, `codex-permissions-cdp-${theme}.png`) });
	}
	await panel.getByRole("button", { name: "选择完全访问" }).click(); await waitMode("full"); assert.equal(await confirmation.count(), 0);
	await page.fill(".composer-input", "SKIFF_WAIT_PERMISSIONS"); await page.getByRole("button", { name: "发送消息", exact: true }).click();
	await page.getByRole("button", { name: "停止生成", exact: true }).waitFor();
	await trigger.click(); assert.equal(await panel.getByRole("button", { name: "选择请求批准" }).isDisabled(), true);
	await page.keyboard.press("Escape"); await page.getByRole("button", { name: "停止生成", exact: true }).click(); await ready();
	assert.equal(await readFile(join(fixture.home, "config.toml"), "utf8"), config);
	console.log(`PASS Codex desktop permissions: inherited read-only, explicit full-access confirmation, effective settings, send/resume, request-approval mode, busy guard, CLI config unchanged; sandbox unavailable=${!!sandboxUnavailable}`);
}
