import { matchesMessage } from "./productMessage";
import test from "node:test";
import assert from "node:assert/strict";
import { CodexRpc } from "../src/rpc/CodexRpc";
import { hydrateCodexTurns } from "../src/chat/codexHistory";

test("Codex RPC correlates out-of-order responses and separates server requests; exit fails pending calls", async () => {
	let handler: (event: { payload: string }) => void = () => {};
	const writes: Record<string, unknown>[] = [];
	const emit = (value: unknown) => handler({ payload: JSON.stringify(value) });
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null } });
	Object.defineProperty(globalThis, "window", { configurable: true, value: {
		__TAURI_INTERNALS__: {
			transformCallback(callback: typeof handler) { handler = callback; return 1; },
			async invoke(command: string, args: Record<string, unknown>) {
				if (command === "plugin:event|listen") return 1;
				if (command === "rpc_send") {
					const value = JSON.parse(String(args.message)); writes.push(value);
					if (value.method === "initialize") queueMicrotask(() => emit({ id: value.id, result: { userAgent: "test" } }));
				}
			},
		},
		__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} },
	} });
	const rpc = new CodexRpc(), events: unknown[] = [];
	rpc.onEvent(event => events.push(event));
	try {
		await rpc.start("D:/test", "chat");
		emit(null); emit([1, 2]); emit("non-protocol output");
		assert.deepEqual(writes.map(write => write.method), ["initialize", "initialized"]);
		const one = rpc.request("one"), two = rpc.request("two");
		emit({ id: writes[2].id, method: "item/fileChange/requestApproval", params: {} });
		emit({ id: writes[3].id, result: "second" }); emit({ id: writes[2].id, result: "first" });
		assert.equal(await one, "first"); assert.equal(await two, "second"); assert.equal(events.length, 1);
		await rpc.respond("approval", { decision: "decline" });
		assert.deepEqual(writes.at(-1), { id: "approval", result: { decision: "decline" } });
		await assert.rejects(rpc.request("timeout", {}, 10), matchesMessage(/超时/));
		assert.equal(writes.filter(write => write.method === "timeout").length, 1);
		const pending = rpc.request("pending"); const rejected = assert.rejects(pending, matchesMessage(/断开/));
		emit({ type: "bridge_exit" }); await rejected;
		await assert.rejects(rpc.request("afterExit"), matchesMessage(/未连接/));
	} finally { await rpc.stop(); Reflect.deleteProperty(globalThis, "window"); Reflect.deleteProperty(globalThis, "localStorage"); }
});

test("Codex history hydrates turn and item pagination and rejects repeated cursors", async () => {
	const calls: string[] = [];
	const rpc = { async request(method: string, params: Record<string, unknown>) {
		calls.push(method);
		if (method === "thread/turns/list") return { data: [{ id: "t", items: [], itemsView: "summary" }], nextCursor: null };
		return { data: [{ item: { id: params.cursor ? "b" : "a", type: "agentMessage", text: "text" } }], nextCursor: params.cursor ? null : "next" };
	} } as unknown as Pick<CodexRpc, "request">;
	const turns = await hydrateCodexTurns(rpc, "thread", { thread: { turns: [] }, turnsBackwardsCursor: "older" });
	assert.equal((turns[0] as { items: unknown[] }).items.length, 2);
	assert.deepEqual(calls, ["thread/turns/list", "thread/items/list", "thread/items/list"]);
	const broken = { request: async () => ({ data: [], nextCursor: "repeated" }) } as unknown as Pick<CodexRpc, "request">;
	await assert.rejects(hydrateCodexTurns(broken, "thread", { thread: {}, turnsBackwardsCursor: "older" }), matchesMessage(/游标重复/));
});

test("Codex path detection can explicitly ignore a saved override", async () => {
	let handler: (event: { payload: string }) => void = () => {};
	const paths: unknown[] = [];
	Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => key === "skiff.harness.v1" ? JSON.stringify({ codexPath: "D:/saved/codex.exe" }) : null } });
	Object.defineProperty(globalThis, "window", { configurable: true, value: {
		__TAURI_INTERNALS__: {
			transformCallback(callback: typeof handler) { handler = callback; return 1; },
			async invoke(command: string, args: Record<string, unknown>) {
				if (command === "plugin:event|listen") return 1;
				if (command === "codex_start") paths.push(args.codexPath);
				if (command === "rpc_send") {
					const value = JSON.parse(String(args.message));
					if (value.method === "initialize") queueMicrotask(() => handler({ payload: JSON.stringify({ id: value.id, result: {} }) }));
				}
			},
		},
		__TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener() {} },
	} });
	try {
		for (const path of [undefined, "", "  D:/test/codex.cmd  "]) {
			const rpc = new CodexRpc();
			try { await rpc.start("D:/project", undefined, path); } finally { await rpc.stop(); }
		}
		assert.deepEqual(paths, ["D:/saved/codex.exe", null, "D:/test/codex.cmd"]);
	} finally { Reflect.deleteProperty(globalThis, "window"); Reflect.deleteProperty(globalThis, "localStorage"); }
});
