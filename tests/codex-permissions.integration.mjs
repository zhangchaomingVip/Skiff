import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { codexFixture, launchCodex } from "./codex.fixture.mjs";
import { applyCodexPermissionMode, codexPermissionParams, permissionMatches, readEffectivePermissions, readPermissionSupport } from "../src/chat/codexPermissions.ts";

const fixture = await codexFixture();
const configBefore = await readFile(join(fixture.home, "config.toml"), "utf8");
const client = launchCodex(fixture);
try {
	await client.initialize(true);
	const support = await readPermissionSupport(client, process.platform === "win32");
	assert.deepEqual(support.disallowed, {});
	const inherited = await client.request("thread/start", { cwd: fixture.root });
	assert.equal(inherited.sandbox.type, "readOnly", "Omitting a mode inherits the fixture config");
	const started = await client.request("thread/start", { cwd: fixture.root, ...codexPermissionParams("ask") });
	const threadId = started.thread.id;
	assert.equal(permissionMatches(readEffectivePermissions(started), "ask", fixture.root), true);
	assert.equal(permissionMatches(await applyCodexPermissionMode(client, threadId, "full"), "full", fixture.root), true);
	const turn = await client.request("turn/start", { threadId, input: [{ type: "text", text: "SKIFF_PERMISSION_CHECK" }] });
	await client.wait("turn/completed", e => e.params.turn.id === turn.turn.id);
	assert.equal(permissionMatches(await applyCodexPermissionMode(client, threadId, "ask"), "ask", fixture.root), true);
	await client.stop();
	const restoredClient = launchCodex(fixture);
	try {
		await restoredClient.initialize(true);
		const restored = await restoredClient.request("thread/resume", { threadId, ...codexPermissionParams("ask") });
		assert.equal(permissionMatches(readEffectivePermissions(restored), "ask", fixture.root), true);
	} finally { await restoredClient.stop(); }
	assert.equal(await readFile(join(fixture.home, "config.toml"), "utf8"), configBefore);
	console.log("PASS real Codex permission inheritance / preset overrides / effective settings ACK / send / restored mode / unchanged CLI config", support.windowsSandbox ?? "non-Windows");
} finally { await client.stop(); await fixture.close(); }
