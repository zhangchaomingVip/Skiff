import { message as productMessage } from "../i18n/message";
import { invoke } from "./invoke";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { harnessPath } from "../chat/harnessConfig";

export interface CodexEvent { method: string; params: Record<string, unknown>; id?: string | number }
/** A server rejection is definitive; transport errors/timeouts have unknown outcomes. */
export class CodexRpcError extends Error {
	readonly code: number;
	constructor(message: string, code: number) { super(message); this.name = "CodexRpcError"; this.code = code; }
}
export const codexPath = () => harnessPath("codex");

/** Bidirectional app-server RPC. Each instance belongs to one process generation. */
export class CodexRpc {
	readonly instanceId = `codex_${crypto.randomUUID()}`;
	private unlisten?: UnlistenFn;
	private seq = 0;
	private live = false;
	private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
	private handlers = new Set<(event: CodexEvent) => void>();
	onEvent(handler: (event: CodexEvent) => void) { this.handlers.add(handler); return () => { this.handlers.delete(handler); }; }
	async start(cwd: string, chatId?: string, pathOverride?: string, experimentalApi = false) {
		this.live = true;
		this.unlisten = await listen<string>(`rpc://${this.instanceId}`, ({ payload }) => this.handleLine(payload));
		try {
			await invoke("codex_start", { instanceId: this.instanceId, chatId: chatId ?? null, cwd, codexPath: (pathOverride === undefined ? codexPath() : pathOverride.trim()) || null });
			await this.request("initialize", { clientInfo: { name: "skiff", title: "Skiff", version: "0.0.1" }, capabilities: { experimentalApi } });
			await this.write({ method: "initialized", params: {} });
		} catch (error) { await this.stop(); throw error; }
	}
	request<T = unknown>(method: string, params: Record<string, unknown> = {}, timeout = 35_000): Promise<T> {
		if (!this.live) return Promise.reject(new Error(productMessage("runtimeContent:codexIsNotConnected")));
		const id = ++this.seq;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(productMessage("flow:codexTimeout", { method }))); }, timeout);
			this.pending.set(id, { resolve: (value) => resolve(value as T), reject, timer });
			void this.write({ id, method, params }).catch((error) => { const pending = this.pending.get(id); if (pending) { clearTimeout(pending.timer); this.pending.delete(id); pending.reject(error); } });
		});
	}
	async respond(id: string | number, result: unknown) { await this.write({ id, result }); }
	async reject(id: string | number) { await this.write({ id, error: { code: -32601, message: "This interaction is not supported by Skiff" } }); }
	private async write(message: unknown) {
		if (!this.live) throw new Error(productMessage("runtimeContent:codexIsNotConnected"));
		let timer: ReturnType<typeof setTimeout> | undefined;
		try { await Promise.race([invoke("rpc_send", { instanceId: this.instanceId, message: JSON.stringify(message) }), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(productMessage("runtimeContent:theCodexWriteOutcomeIsUnknownReconnectTo"))), 10_000); })]); }
		finally { clearTimeout(timer); }
	}
	private fail(message: string) { for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error(message)); } this.pending.clear(); }
	private handleLine(line: string) {
		if (!this.live) return;
		let value: Record<string, unknown>;
		try { const parsed: unknown = JSON.parse(line); if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return; value = parsed as Record<string, unknown>; } catch { return; }
		if (value.type === "bridge_exit") { this.live = false; this.fail(productMessage("runtimeContent:codexDisconnected")); this.handlers.forEach((handler) => handler({ method: "bridge/exit", params: {} })); return; }
		if (typeof value.method === "string") { this.handlers.forEach((handler) => handler({ method: value.method as string, params: value.params && typeof value.params === "object" && !Array.isArray(value.params) ? value.params as Record<string, unknown> : {}, ...(typeof value.id === "string" || typeof value.id === "number" ? { id: value.id } : {}) })); return; }
		if (typeof value.id !== "number") return;
		const pending = this.pending.get(value.id);
		if (!pending) return;
		clearTimeout(pending.timer); this.pending.delete(value.id);
		if (value.error) { const error = value.error as Record<string, unknown>; pending.reject(new CodexRpcError(String(error.message ?? productMessage("runtimeContent:codexRequestFailed")), typeof error.code === "number" ? error.code : -32603)); }
		else pending.resolve(value.result);
	}
	async stop() {
		this.live = false; this.unlisten?.(); this.unlisten = undefined; this.fail(productMessage("runtimeContent:codexConnectionClosed"));
		await invoke("rpc_stop", { instanceId: this.instanceId });
	}
}
