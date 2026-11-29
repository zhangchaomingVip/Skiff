import type { Delivery } from "./interactions";
import type { SessionState } from "./types";

/** Capture the intended turn once. A rejected steer must never become turn/start. */
export function codexInput(threadId: string, text: string, running: boolean, turnId?: string, delivery?: Delivery, selection?: SessionState["codexSelection"]) {
	const input = [{ type: "text", text }];
	if (running || delivery === "steer") {
		if (!running || !turnId) throw new Error("当前轮次已结束或尚未就绪，插话未发送。输入已保留，请核对后再次发送。");
		return { method: "turn/steer", params: { threadId, expectedTurnId: turnId, input } };
	}
	return { method: "turn/start", params: { threadId, input, ...(selection?.model ? { model: selection.model } : {}), ...(selection?.effort ? { effort: selection.effort } : {}) } };
}
