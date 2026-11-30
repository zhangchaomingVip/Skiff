import test from "node:test";
import assert from "node:assert/strict";
import { HARNESS_CONFIG_EVENT, harnessPath, readHarnessConfig, writeHarnessConfig } from "../src/chat/harnessConfig.ts";

function storageFixture() {
	const entries = new Map<string, string>();
	const events: string[] = [];
	const storage = { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value) };
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
	Object.defineProperty(globalThis, "window", { configurable: true, value: { dispatchEvent: (event: Event) => { events.push(event.type); return true; } } });
	return { entries, events };
}

test("harness preferences default to pi and migrate the existing Codex path without writing", () => {
	const { entries, events } = storageFixture();
	entries.set("skiff.codex.path", "  C:\\tools\\codex.cmd  ");
	assert.deepEqual(readHarnessConfig(), { claudePath: "", defaultEngine: "pi", piPath: "", codexPath: "C:\\tools\\codex.cmd" });
	assert.equal(harnessPath("pi"), undefined);
	assert.equal(harnessPath("codex"), "C:\\tools\\codex.cmd");
	assert.equal(entries.has("skiff.harness.v1"), false);
	assert.deepEqual(events, []);
});

test("saving automatic Codex detection overrides its legacy path and notifies readers", () => {
	const { entries, events } = storageFixture();
	entries.set("skiff.codex.path", "old-codex.exe");
	writeHarnessConfig({ claudePath: "", defaultEngine: "codex", piPath: "  C:\\pi tools\\pi.cmd ", codexPath: " " });
	assert.deepEqual(readHarnessConfig(), { claudePath: "", defaultEngine: "codex", piPath: "C:\\pi tools\\pi.cmd", codexPath: "" });
	assert.equal(harnessPath("codex"), undefined);
	assert.deepEqual(events, [HARNESS_CONFIG_EVENT]);
});

test("invalid and partial saved preferences keep usable defaults and the legacy path", () => {
	const { entries } = storageFixture();
	entries.set("skiff.codex.path", "codex.cmd");
	for (const value of ["invalid json", "null", "[]", '{"defaultEngine":"unknown","piPath":42}']) {
		entries.set("skiff.harness.v1", value);
		assert.deepEqual(readHarnessConfig(), { claudePath: "", defaultEngine: "pi", piPath: "", codexPath: "codex.cmd" });
	}
});

test("a failed preference save does not publish a success event", () => {
	const { events } = storageFixture();
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { setItem() { throw new Error("Storage unavailable"); } } });
	assert.throws(() => writeHarnessConfig({ claudePath: "", defaultEngine: "codex", piPath: "", codexPath: "codex" }), /Storage unavailable/);
	assert.deepEqual(events, []);
});

test("Claude preference and path roundtrip independently of pi and Codex", () => {
	storageFixture();
	writeHarnessConfig({ defaultEngine: "claude", claudePath: " C:\\tools\\claude.exe ", piPath: "pi", codexPath: "codex" });
	assert.equal(readHarnessConfig().defaultEngine, "claude");
	assert.equal(harnessPath("claude"), "C:\\tools\\claude.exe");
	assert.equal(harnessPath("codex"), "codex");
});
