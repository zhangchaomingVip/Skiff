import { ClaudeRpc } from "../rpc/ClaudeRpc";
import { claudeHistory } from "./claudeState";
import { fingerprint, runtimeHistory, type HistoryProjection } from "./historySearch";

export async function readClaudeHistory(sessionId: string, cwd: string): Promise<HistoryProjection> {
	const rpc = new ClaudeRpc();
	try {
		await rpc.start(cwd, `history:${crypto.randomUUID()}`);
		const frames = await rpc.request<unknown[]>("history", { sessionId, cwd });
		const messages = runtimeHistory(claudeHistory(frames));
		return { version: fingerprint({ role: "assistant", text: JSON.stringify(messages) }), messages };
	} finally { await rpc.stop(); }
}
