import { message as productMessage } from "../i18n/message";
import { invoke } from "./invoke";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { harnessPath } from "../chat/harnessConfig";

export interface ClaudeEvent { method: string; params: Record<string, unknown> }
export class ClaudeRpc {
	readonly instanceId = `claude_${crypto.randomUUID()}`;
	private unlisten?: UnlistenFn;
	private seq = 0;
	private live = true;
	private pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
	private handlers = new Set<(event: ClaudeEvent) => void>();
	onEvent(handler: (event: ClaudeEvent) => void) { this.handlers.add(handler); return () => { this.handlers.delete(handler); }; }
	async start(cwd: string, chatId: string) {
		this.unlisten = await listen<string>(`rpc://${this.instanceId}`, ({ payload }) => this.receive(payload));
		return invoke<string>("claude_start", { instanceId: this.instanceId, chatId, cwd, claudePath: harnessPath("claude") ?? null });
	}
	request<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
		if (!this.live) return Promise.reject(new Error(productMessage("runtimeContent:claudeIsNotConnected")));
		const id = ++this.seq;
		return new Promise<T>((resolve, reject) => {
			const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(productMessage("runtimeContent:theClaudeOperationTimedOutTheOutcomeIs"))); }, 60_000);
			this.pending.set(id, { resolve: value => resolve(value as T), reject, timer });
			void invoke("rpc_send", { instanceId: this.instanceId, message: JSON.stringify({ id, method, params }) }).catch(() => {
				const pending = this.pending.get(id); if (pending) { clearTimeout(timer); this.pending.delete(id); reject(new Error(productMessage("runtimeContent:couldNotWriteToClaudeReconnect"))); }
			});
		});
	}
	private receive(line: string) {
		if (!this.live) return;
		let value; try { value = JSON.parse(line); } catch { return; }
		if (typeof value.method === "string") {
			// Pending requests must reject with the event's own reason; a generic
			// message here would overwrite it in the session error banner.
			if (value.method === "disconnected") this.fail(new Error(String(value.params?.message ?? productMessage("runtimeContent:claudeDisconnected"))));
			this.handlers.forEach(handler => handler(value)); return;
		}
		const pending = this.pending.get(value.id); if (!pending) return;
		clearTimeout(pending.timer); this.pending.delete(value.id);
		if (value.error) pending.reject(new Error(String(value.error.message))); else pending.resolve(value.result);
	}
	private fail(error?: Error) { const reason = error ?? new Error(productMessage("runtimeContent:claudeDisconnected")); for (const request of this.pending.values()) { clearTimeout(request.timer); request.reject(reason); } this.pending.clear(); }
	async stop() { this.live = false; this.unlisten?.(); this.fail(); await invoke("rpc_stop", { instanceId: this.instanceId }); }
}
