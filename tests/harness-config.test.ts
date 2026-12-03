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
	assert.deepEqual(readHarnessConfig(), { order: ["pi", "codex", "claude"], claudePath: "", defaultEngine: "pi", piPath: "", codexPath: "C:\\tools\\codex.cmd", enabled: { pi: true, codex: true, claude: true } });
	assert.equal(harnessPath("pi"), undefined);
	assert.equal(harnessPath("codex"), "C:\\tools\\codex.cmd");
	assert.equal(entries.has("skiff.harness.v1"), false);
	assert.deepEqual(events, []);
});

test("saving automatic Codex detection overrides its legacy path and notifies readers", () => {
	const { entries, events } = storageFixture();
	entries.set("skiff.codex.path", "old-codex.exe");
	writeHarnessConfig({ claudePath: "", defaultEngine: "codex", piPath: "  C:\\pi tools\\pi.cmd ", codexPath: " ", enabled: { pi: true, codex: true, claude: true } });
	assert.deepEqual(readHarnessConfig(), { order: ["pi", "codex", "claude"], claudePath: "", defaultEngine: "codex", piPath: "C:\\pi tools\\pi.cmd", codexPath: "", enabled: { pi: true, codex: true, claude: true } });
	assert.equal(harnessPath("codex"), undefined);
	assert.deepEqual(events, [HARNESS_CONFIG_EVENT]);
});

test("invalid and partial saved preferences keep usable defaults and the legacy path", () => {
	const { entries } = storageFixture();
	entries.set("skiff.codex.path", "codex.cmd");
	for (const value of ["invalid json", "null", "[]", '{"defaultEngine":"unknown","piPath":42}']) {
		entries.set("skiff.harness.v1", value);
		assert.deepEqual(readHarnessConfig(), { order: ["pi", "codex", "claude"], claudePath: "", defaultEngine: "pi", piPath: "", codexPath: "codex.cmd", enabled: { pi: true, codex: true, claude: true } });
	}
});

test("a failed preference save does not publish a success event", () => {
	const { events } = storageFixture();
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { setItem() { throw new Error("Storage unavailable"); } } });
	assert.throws(() => writeHarnessConfig({ claudePath: "", defaultEngine: "codex", piPath: "", codexPath: "codex", enabled: { pi: true, codex: true, claude: true } }), /Storage unavailable/);
	assert.deepEqual(events, []);
});

test("Claude preference and path roundtrip independently of pi and Codex", () => {
	storageFixture();
	writeHarnessConfig({ defaultEngine: "claude", claudePath: " C:\\tools\\claude.exe ", piPath: "pi", codexPath: "codex", enabled: { pi: true, codex: true, claude: true } });
	assert.equal(readHarnessConfig().defaultEngine, "claude");
	assert.equal(harnessPath("claude"), "C:\\tools\\claude.exe");
	assert.equal(harnessPath("codex"), "codex");
});

test("pi can be disabled in saved preferences", () => {
	storageFixture();
	writeHarnessConfig({ defaultEngine: "codex", claudePath: "", piPath: "", codexPath: "", enabled: { pi: false, codex: true, claude: false } });
	assert.deepEqual(readHarnessConfig().enabled, { pi: false, codex: true, claude: false });
	assert.equal(readHarnessConfig().defaultEngine, "codex");
});

test("a disabled default engine falls back to the first enabled app in order", () => {
	storageFixture();
	writeHarnessConfig({ defaultEngine: "pi", claudePath: "", piPath: "", codexPath: "", order: ["claude", "codex", "pi"], enabled: { pi: false, codex: true, claude: true } });
	assert.equal(readHarnessConfig().defaultEngine, "claude");
});

test("preferences always keep at least one enabled app", () => {
	storageFixture();
	writeHarnessConfig({ defaultEngine: "pi", claudePath: "", piPath: "", codexPath: "", enabled: { pi: false, codex: false, claude: false } });
	assert.deepEqual(readHarnessConfig().enabled, { pi: true, codex: false, claude: false });
	assert.equal(readHarnessConfig().defaultEngine, "pi");
});

test("application order survives preference updates and repairs partial or invalid lists", () => {
	const { entries } = storageFixture();
	for (const order of [null, "codex", ["claude", "claude", "unknown", 42]]) {
		entries.set("skiff.harness.v1", JSON.stringify({ order }));
		assert.deepEqual(readHarnessConfig().order, Array.isArray(order) ? ["claude", "pi", "codex"] : ["pi", "codex", "claude"]);
	}
	writeHarnessConfig({ ...readHarnessConfig(), order: ["codex", "claude", "pi"] });
	const { order, ...config } = readHarnessConfig();
	writeHarnessConfig({ ...config, piPath: "new-pi.cmd" });
	assert.deepEqual(readHarnessConfig().order, order);
	assert.equal(readHarnessConfig().piPath, "new-pi.cmd");
});
