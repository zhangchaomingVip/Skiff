import { message as productMessage } from "../i18n/message";
import { CodexRpc } from "../rpc/CodexRpc";
import { codexHistory, record } from "./codexState";
import { fingerprint, runtimeHistory, type HistoryProjection } from "./historySearch";

/** Hydrate omitted turns/items with the selected CLI's paginated v2 APIs. */
export async function hydrateCodexTurns(rpc: Pick<CodexRpc, "request">, threadId: string, result: Record<string, unknown>, alive = () => true): Promise<unknown[]> {
	const thread = record(result.thread);
	let turns = Array.isArray(thread.turns) ? thread.turns.map(record) : [];
	if (result.turnsBackwardsCursor || !Array.isArray(thread.turns)) {
		turns = [];
		let cursor: unknown = null;
		const seen = new Set<unknown>();
		do {
			if (!alive()) throw new Error(productMessage("runtimeContent:chatClosed"));
			if (seen.has(cursor)) throw new Error(productMessage("runtimeContent:codexHistoryPaginationRepeatedACursor")); seen.add(cursor);
			const page = await rpc.request<Record<string, unknown>>("thread/turns/list", { threadId, cursor, sortDirection: "asc", limit: 100 });
			turns.push(...(Array.isArray(page.data) ? page.data.map(record) : [])); cursor = page.nextCursor;
		} while (cursor);
	}
	for (const turn of turns) {
		if (!turn.itemsView || turn.itemsView === "full") continue;
		let cursor: unknown = null;
		const items: unknown[] = [], seen = new Set<unknown>();
		do {
			if (!alive()) throw new Error(productMessage("runtimeContent:chatClosed"));
			if (seen.has(cursor)) throw new Error(productMessage("runtimeContent:codexMessagePaginationRepeatedACursor")); seen.add(cursor);
			const page = await rpc.request<Record<string, unknown>>("thread/items/list", { threadId, turnId: turn.id, cursor, sortDirection: "asc", limit: 100 });
			items.push(...(Array.isArray(page.data) ? page.data.map(entry => record(entry).item) : [])); cursor = page.nextCursor;
		} while (cursor);
		turn.items = items;
	}
	return [...new Map(turns.map(turn => [turn.id, turn])).values()];
}

export async function readCodexHistory(threadId: string, cwd: string): Promise<HistoryProjection> {
	const rpc = new CodexRpc();
	try {
		await rpc.start(cwd);
		const result = await rpc.request<Record<string, unknown>>("thread/read", { threadId, includeTurns: true });
		const turns = await hydrateCodexTurns(rpc, threadId, result);
		const messages = runtimeHistory(codexHistory(turns));
		return { version: fingerprint({ role: "assistant", text: JSON.stringify(messages) }), messages };
	} finally { await rpc.stop(); }
}
