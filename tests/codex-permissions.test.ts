import { matchesMessage } from "./productMessage";
import test from "node:test";
import assert from "node:assert/strict";
import { CodexRpcError, type CodexEvent } from "../src/rpc/CodexRpc";
import { applyCodexPermissionMode, codexPermissionParams, effectivePermissionLabel, normalizePermissionMode, permissionBlockReason, permissionMatches, readEffectivePermissions, readPermissionSupport } from "../src/chat/codexPermissions";
import { normalizeWorkspace, selectConversationHarness, type Conversation } from "../src/chat/workspace";

const ask = { approvalPolicy: "on-request", approvalsReviewer: "user", sandbox: { type: "workspaceWrite", networkAccess: false, writableRoots: [] } };
const full = { approvalPolicy: "never", approvalsReviewer: "user", sandbox: { type: "dangerFullAccess" } };
test("permission presets are conversation overrides; legacy requests have no policy fields", () => {
	assert.deepEqual(codexPermissionParams(), {});
	assert.deepEqual(codexPermissionParams("ask"), { permissions: ":workspace", approvalPolicy: "on-request", approvalsReviewer: "user" });
	assert.deepEqual(codexPermissionParams("full"), { permissions: ":danger-full-access", approvalPolicy: "never", approvalsReviewer: "user" });
	assert.equal(normalizePermissionMode("never"), undefined);
	const draft: Conversation = { id: "draft", projectId: "p", hasMessages: false, title: "新对话", updatedAt: 1 };
	assert.equal(selectConversationHarness(draft, "codex").codexPermissionMode, "ask");
	assert.equal(selectConversationHarness({ ...draft, engine: "codex", codexPermissionMode: "full", codexFullAccessConfirmed: true }, "pi").codexPermissionMode, undefined);
	const restored = normalizeWorkspace({ version: 1, activeId: "draft", projects: [{ id: "p", name: "Project", path: "/p" }], chats: [{ ...draft, engine: "codex", hasMessages: true }, { ...draft, id: "saved", engine: "codex", codexPermissionMode: "full", codexFullAccessConfirmed: true }] })!;
	assert.equal(restored.chats[0].codexPermissionMode, undefined);
	assert.equal(restored.chats[1].codexPermissionMode, "full");
	assert.equal(restored.chats[1].codexFullAccessConfirmed, true);
});
test("actual filesystem, network, reviewer and approval policy must all match", () => {
	const effective = readEffectivePermissions(ask)!;
	assert.equal(permissionMatches(effective, "ask", "/p"), true);
	for (const change of [{ network: true }, { approval: "never" }, { reviewer: "auto_review" }, { reviewer: "unknown" }, { writableRoots: ["/outside"] }, { sandbox: "readOnly" }]) assert.equal(permissionMatches({ ...effective, ...change }, "ask", "/p"), false);
	assert.equal(permissionMatches({ ...effective, writableRoots: ["C:\\Project\\"] }, "ask", "c:/project"), true);
	assert.equal(permissionMatches({ ...effective, writableRoots: ["/Project"] }, "ask", "/project"), false);
	assert.equal(effectivePermissionLabel({ ...effective, reviewer: "auto_review" }), "自动审查");
	assert.equal(effectivePermissionLabel(readEffectivePermissions(full)), "完全访问");
	assert.equal(readEffectivePermissions({}), undefined);
});
test("unconfirmed changes and an unavailable Windows sandbox block sending, without escalating", () => {
	const effective = readEffectivePermissions(ask)!;
	assert.equal(permissionBlockReason({ mode: "ask", effective, support: { disallowed: {}, windowsSandbox: "ready" } }, "/p"), undefined);
	assert.match(permissionBlockReason({ mode: "ask", effective, support: { disallowed: {}, windowsSandbox: "notConfigured" } }, "/p")!, /Windows/);
	assert.ok(permissionBlockReason({ mode: "ask", effective: readEffectivePermissions(full) }, "/p"));
	assert.ok(permissionBlockReason({ effective, uncertain: true }, "/p"));
	assert.ok(permissionBlockReason({ effective, changing: true }, "/p"));
	assert.equal(permissionBlockReason({ effective, support: { disallowed: {}, windowsSandbox: "notConfigured" } }, "/p"), undefined, "Legacy inherited conversations keep their previous policy");
});
test("managed restrictions and unsupported profile discovery stay visible", async () => {
	const rpc = { request: async <T,>(method: string): Promise<T> => ({ "configRequirements/read": { requirements: { allowedSandboxModes: ["workspace-write"] } }, "permissionProfile/list": { data: [{ id: ":workspace", allowed: true }, { id: ":danger-full-access", allowed: true }] }, "windowsSandbox/readiness": { status: "updateRequired" } }[method] as T) };
	const support = await readPermissionSupport(rpc, true);
	assert.equal(support.disallowed.ask, undefined); assert.ok(support.disallowed.full); assert.equal(support.windowsSandbox, "updateRequired");
	const unavailable = await readPermissionSupport({ request: async () => { throw new CodexRpcError("unsupported", -32601); } }, true);
	assert.ok(unavailable.disallowed.ask); assert.ok(unavailable.disallowed.full); assert.equal(unavailable.windowsSandbox, "unknown");
});
test("settings ACK waits for this thread's effective permissions and cleans up its subscription", async () => {
	let handler: ((event: CodexEvent) => void) | undefined;
	let acknowledged = false;
	const rpc = { onEvent: (fn: (event: CodexEvent) => void) => { handler = fn; return () => { handler = undefined; }; }, request: async <T,>(method: string, params: Record<string, unknown>): Promise<T> => { assert.equal(method, "thread/settings/update"); assert.equal(params.permissions, ":danger-full-access"); acknowledged = true; return {} as T; } };
	let done = false;
	const change = applyCodexPermissionMode(rpc, "thread-a", "full").then(value => { done = true; return value; });
	await Promise.resolve(); assert.equal(acknowledged, true); assert.equal(done, false);
	handler!({ method: "thread/settings/updated", params: { threadId: "other", threadSettings: full } });
	await Promise.resolve(); assert.equal(done, false);
	handler!({ method: "thread/settings/updated", params: { threadId: "thread-a", threadSettings: full } });
	assert.equal(permissionMatches(await change, "full", "/p"), true); assert.equal(handler, undefined);
	await assert.rejects(applyCodexPermissionMode(rpc, "thread-a", "full", 15), matchesMessage(/未确认/)); assert.equal(handler, undefined);
	await assert.rejects(applyCodexPermissionMode({ ...rpc, request: async () => { throw new CodexRpcError("policy denied", -32600); } }, "thread-a", "full"), matchesMessage(/policy denied/)); assert.equal(handler, undefined);
});
