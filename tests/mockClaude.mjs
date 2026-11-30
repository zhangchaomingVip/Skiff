export function installMockClaude(emit, storage) {
	const processes = new Map(), histories = new Map(JSON.parse(storage?.getItem("skiff.test.claude") ?? "[]"));
	const models = [{ id: "sonnet", name: "Sonnet", thinkingLevels: ["low", "medium", "high"] }, { id: "opus", name: "Opus", thinkingLevels: ["low", "medium", "high", "max"] }];
	return {
		handles: (command, args) => command === "claude_start" || (["rpc_send", "rpc_stop"].includes(command) && args.instanceId?.startsWith("claude_")),
		async invoke(command, args) {
			if (command === "claude_start") { processes.set(args.instanceId, { sessionId: crypto.randomUUID(), selection: {}, messages: [] }); return "C:/mock/claude.exe"; }
			const process = processes.get(args.instanceId);
			if (command === "rpc_stop") { if (process) clearTimeout(process.timer); processes.delete(args.instanceId); return; }
			if (!process) throw Error("Claude preview disconnected");
			const request = JSON.parse(args.message), p = request.params;
			const event = (method, params) => emit(args.instanceId, { method, params });
			const reply = value => emit(args.instanceId, { id: request.id, result: value });
			const snapshot = () => ({ sessionId: process.messages.length ? process.sessionId : undefined, selection: process.selection, model: process.selection.model || "sonnet", effort: process.selection.effort || "medium", models });
			const persist = () => { histories.set(process.sessionId, process.messages); storage?.setItem("skiff.test.claude", JSON.stringify([...histories])); };
			if (request.method === "initialize") { process.sessionId = p.sessionId || process.sessionId; process.messages = histories.get(process.sessionId) || []; process.selection = p.selection || {}; reply({ ...snapshot(), history: process.messages }); return; }
			if (request.method === "select") { process.selection = p.selection; reply(snapshot()); return; }
			if (request.method === "refresh") { reply(snapshot()); return; }
			if (request.method === "history") { reply(histories.get(p.sessionId) || []); return; }
			if (request.method === "interrupt") { clearTimeout(process.timer); event("result", { interrupted: true, message: { is_error: true } }); reply({}); return; }
			if (request.method === "prompt") {
				const user = { type: "user", uuid: crypto.randomUUID(), message: { role: "user", content: p.text } }; process.messages.push(user);
				event("turn/started", { message: user }); event("snapshot", snapshot()); reply({ accepted: true });
				process.timer = setTimeout(() => {
					const assistant = { type: "assistant", uuid: crypto.randomUUID(), message: { id: crypto.randomUUID(), role: "assistant", model: snapshot().model, content: [{ type: "text", text: "Claude 预览回复" }], usage: { input_tokens: 10, output_tokens: 5 } } };
					process.messages.push(assistant); persist(); event("sdk", { message: assistant }); event("result", { message: { is_error: false } });
				}, 100);
			}
		},
	};
}
