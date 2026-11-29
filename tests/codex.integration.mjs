import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { codexFixture, launchCodex } from "./codex.fixture.mjs";

const fixture = await codexFixture();
const clients = [];
try {
	const first = launchCodex(fixture); clients.push(first); await first.initialize();
	const { thread } = await first.request("thread/start", { cwd: fixture.root });
	const result = await first.request("turn/start", { threadId: thread.id, input: [{ type: "text", text: "SKIFF_HELLO" }] });
	const completed = await first.wait("turn/completed", e => e.params.turn.id === result.turn.id);
	assert.equal(completed.params.turn.status, "completed");
	assert.ok(first.events.some(e => e.method === "item/agentMessage/delta"));
	assert.ok(JSON.stringify(fixture.requests).includes("SKIFF_HELLO"));
	console.log("PASS real Codex initialize / start / streaming / completed");
	const catalog = [], cursors = new Set();
	let cursor;
	do {
		const page = await first.request("model/list", { includeHidden: false, limit: 2, ...(cursor ? { cursor } : {}) });
		assert.ok(Array.isArray(page.data));
		for (const model of page.data) {
			assert.equal(typeof model.model, "string"); assert.ok(model.model);
			assert.ok(Array.isArray(model.supportedReasoningEfforts)); catalog.push(model);
		}
		cursor = page.nextCursor;
		if (cursor) { assert.ok(!cursors.has(cursor)); cursors.add(cursor); }
	} while (cursor);
	const picked = catalog.find(model => model.model !== "gpt-5.4" && model.supportedReasoningEfforts.some(option => option.reasoningEffort === "high"));
	assert.ok(picked, "Codex catalog exposes another model with declared high effort");
	const changed = await first.request("turn/start", { threadId: thread.id, model: picked.model, effort: "high", input: [{ type: "text", text: "SKIFF_MODEL_CHANGE" }] });
	await first.wait("turn/completed", e => e.params.turn.id === changed.turn.id);
	const modelRequest = fixture.requests.find(request => JSON.stringify(request.input).includes("SKIFF_MODEL_CHANGE"));
	assert.ok(modelRequest); assert.equal(modelRequest.model, picked.model); assert.equal(modelRequest.reasoning?.effort, "high");
	console.log("PASS model/list pagination / declared model and reasoning applied to next turn");
	const second = launchCodex(fixture); clients.push(second); await second.initialize();
	const other = await second.request("thread/start", { cwd: fixture.root }); assert.notEqual(other.thread.id, thread.id);
	if (process.platform === "win32") console.log("Codex root working set (MiB)", execFileSync("powershell.exe", ["-NoProfile", "-Command", `Get-Process -Id ${first.pid},${second.pid} | ForEach-Object { [math]::Round($_.WorkingSet64 / 1MB, 1) }`], { windowsHide: true, encoding: "utf8" }).trim());
	await first.stop(); clients.splice(clients.indexOf(first), 1);
	const restored = await second.request("thread/resume", { threadId: thread.id });
	assert.ok(JSON.stringify(restored.thread.turns).includes("Codex 本地链路验证成功"));
	assert.equal(restored.model, picked.model); assert.equal(restored.reasoningEffort, "high");
	console.log("PASS concurrent processes / persistent thread resume");
	const waiting = await second.request("turn/start", { threadId: thread.id, input: [{ type: "text", text: "SKIFF_WAIT" }] });
	await second.wait("turn/started", e => e.params.turn.id === waiting.turn.id);
	await new Promise(resolve => setTimeout(resolve, 150));
	await second.request("turn/interrupt", { threadId: thread.id, turnId: waiting.turn.id });
	const interrupted = await second.wait("turn/completed", e => e.params.turn.id === waiting.turn.id);
	assert.equal(interrupted.params.turn.status, "interrupted");
	console.log("PASS interrupt");
	const steering = await second.request("turn/start", { threadId: thread.id, input: [{ type: "text", text: "SKIFF_WAIT_STEER" }] });
	await second.wait("turn/started", e => e.params.turn.id === steering.turn.id);
	const requestDeadline = Date.now() + 10000;
	while (!fixture.requests.some(r => JSON.stringify(r.input).includes("SKIFF_WAIT_STEER"))) { if (Date.now() > requestDeadline) throw new Error("Missing waiting model request"); await new Promise(resolve => setTimeout(resolve, 20)); }
	await assert.rejects(second.request("turn/steer", { threadId: thread.id, expectedTurnId: "wrong-turn", input: [{ type: "text", text: "MUST_NOT_SEND" }] }));
	const steered = await second.request("turn/steer", { threadId: thread.id, expectedTurnId: steering.turn.id, input: [{ type: "text", text: "SKIFF_STEER_FOLLOW_THIS" }] });
	assert.equal(steered.turnId, steering.turn.id);
	fixture.releaseWaits();
	await second.wait("turn/completed", e => e.params.turn.id === steering.turn.id);
	assert.ok(fixture.requests.some(r => JSON.stringify(r.input).includes("SKIFF_STEER_FOLLOW_THIS")));
	assert.ok(!fixture.requests.some(r => JSON.stringify(r.input).includes("MUST_NOT_SEND")));
	assert.equal(second.events.filter(e => e.method === "turn/started" && e.params.turn.id === steering.turn.id).length, 1);
	await assert.rejects(second.request("turn/steer", { threadId: thread.id, expectedTurnId: steering.turn.id, input: [{ type: "text", text: "LATE_STEER" }] }));
	console.log("PASS steer same turn / expected-turn guard / completed-turn rejection");
	const approvalThread = await second.request("thread/start", { cwd: fixture.root });
	await second.request("turn/start", { threadId: approvalThread.thread.id, input: [{ type: "text", text: "SKIFF_APPROVAL" }] });
	const approval = await second.wait("item/commandExecution/requestApproval", e => e.params.threadId === approvalThread.thread.id);
	second.send({ id: approval.id, result: { decision: "accept" } });
	await second.wait("turn/completed", e => e.params.threadId === approvalThread.thread.id);
	assert.ok(JSON.stringify(fixture.requests).includes("SKIFF_TOOL_OK"));
	console.log("PASS command approval / tool execution");
} finally { await Promise.allSettled(clients.map(c => c.stop())); await fixture.close(); }
