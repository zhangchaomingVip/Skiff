import assert from "node:assert/strict";
import { join } from "node:path";

export async function verifyClaude(page, fixture, artifacts) {
	page.setDefaultTimeout(30000);
	const ready = () => page.waitForFunction(() => !document.querySelector(".session-loading") && document.querySelector(".model-trigger")?.getAttribute("aria-busy") === "false", undefined, { timeout: 60000 });
	const send = async text => {
		const count = fixture.requests.length;
		await page.fill(".composer-input", text); await page.getByRole("button", { name: "发送消息", exact: true }).click();
		const deadline = Date.now() + 30000;
		while (fixture.requests.length === count) { if (Date.now() > deadline) throw Error(`No Claude request for ${text}: ${await page.locator(".chat").innerText()}`); await new Promise(resolve => setTimeout(resolve, 25)); }
	};
	const settled = () => page.waitForFunction(() => !document.querySelector('[aria-label="停止生成"]') && !document.querySelector(".session-loading") && document.querySelector(".model-trigger")?.getAttribute("aria-busy") === "false", undefined, { timeout: 60000 });
	await ready();
	const status = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("harness_status", { engine: "claude", path: null }));
	assert.match(status.version, /Claude Code/);
	assert.match(await page.locator(".harness-trigger").textContent(), /Claude/);
	assert.match(await page.locator(".model-trigger").textContent(), /跟随 Claude 配置/);
	await send("CLAUDE_FIRST_DESKTOP");
	await page.getByText("Claude 本地链路验证成功", { exact: true }).first().waitFor(); await settled();
	assert.equal(fixture.requests.at(-1).route, "a");
	assert.equal(await page.locator(".harness-trigger").count(), 0);
	await fixture.configure("b");
	await send("CLAUDE_SWITCH_DESKTOP"); await settled();
	assert.equal(fixture.requests.at(-1).route, "b"); assert.equal(fixture.requests.at(-1).auth, true);
	assert.equal(fixture.requests.at(-1).model, "claude-opus-4-6");
	await send("CLAUDE_APPROVAL");
	const approval = page.getByRole("dialog", { name: "允许 Claude 使用 Write？", exact: true });
	await approval.waitFor(); await approval.getByRole("button", { name: "是", exact: true }).click(); await settled();
	await send("CLAUDE_QUESTION");
	const question = page.getByRole("dialog", { name: "Claude 需要补充信息", exact: true });
	await question.getByRole("combobox").selectOption("蓝色");
	await question.getByRole("button", { name: "是", exact: true }).click(); await settled();
	await send("CLAUDE_WAIT");
	await page.getByRole("button", { name: "停止生成", exact: true }).click(); await settled();
	await send("CLAUDE_AFTER_STOP_DESKTOP"); await settled();
	for (const theme of ["light", "dark"]) {
		await page.evaluate(theme => window.dispatchEvent(new CustomEvent("skiff:theme-request", { detail: theme })), theme);
		await page.screenshot({ path: join(artifacts, `claude-${theme}.png`) });
	}
	await page.reload(); await ready();
	await page.getByText("CLAUDE_FIRST_DESKTOP", { exact: true }).first().waitFor();
	await send("CLAUDE_RESUMED_DESKTOP"); await settled();
	assert.ok(fixture.requests.at(-1).body.messages.some(m => JSON.stringify(m).includes("CLAUDE_FIRST_DESKTOP")));
	console.log("PASS Claude desktop: SDK streaming, CC Switch, approvals, questions, stop, themes and restored history");
}
