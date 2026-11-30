import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

export async function codexFixture() {
	const root = await mkdtemp(join(tmpdir(), "skiff-codex-test-"));
	const home = join(root, "codex"); await mkdir(home);
	const requests = [];
	const held = new Map();
	const server = createServer((req, res) => {
		let body = ""; req.on("data", (d) => body += d);
		req.on("end", async () => {
			if (!req.url.includes("responses")) { res.writeHead(404); res.end("{}"); return; }
			const payload = JSON.parse(body); requests.push(payload);
			res.writeHead(200, { "Content-Type": "text/event-stream" });
			let seq = 0;
			const event = (type, fields) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: seq++, ...fields })}\n\n`);
			const id = `resp_${requests.length}`;
			const base = { id, object: "response", created_at: Math.floor(Date.now() / 1000), model: payload.model, status: "in_progress", output: [] };
			event("response.created", { response: base });
			const user = JSON.stringify((payload.input ?? []).filter(item => item.role === "user").at(-1));
			if (user?.includes("SKIFF_WAIT")) {
				held.set(res, () => { event("response.completed", { response: { ...base, status: "completed", usage: { input_tokens: 40, output_tokens: 0, total_tokens: 40 } } }); res.end(); });
				res.on("close", () => held.delete(res)); return;
			}
			if (user?.includes("SKIFF_APPROVAL") && !(payload.input ?? []).some(item => item.type === "function_call_output" && item.call_id === "skiff-test-tool")) {
				const item = { type: "function_call", id: "fc-skiff", call_id: "skiff-test-tool", name: "exec_command", arguments: JSON.stringify({ cmd: "Write-Output SKIFF_TOOL_OK", shell: "powershell.exe", login: false, sandbox_permissions: "require_escalated", justification: "Allow the isolated Skiff echo test?" }), status: "completed" };
				event("response.output_item.added", { output_index: 0, item: { ...item, arguments: "", status: "in_progress" } });
				event("response.function_call_arguments.delta", { item_id: item.id, output_index: 0, delta: item.arguments });
				event("response.function_call_arguments.done", { item_id: item.id, output_index: 0, arguments: item.arguments });
				event("response.output_item.done", { output_index: 0, item });
				event("response.completed", { response: { ...base, status: "completed", output: [item], usage: { input_tokens: 40, output_tokens: 12, total_tokens: 52 } } }); res.end(); return;
			}
			const text = "Codex 本地链路验证成功。";
			const item = { type: "message", id: `msg_${requests.length}`, role: "assistant", status: "in_progress", content: [] };
			event("response.output_item.added", { output_index: 0, item });
			event("response.content_part.added", { item_id: item.id, output_index: 0, content_index: 0, part: { type: "output_text", text: "", annotations: [] } });
			event("response.output_text.delta", { item_id: item.id, output_index: 0, content_index: 0, delta: text });
			event("response.output_text.done", { item_id: item.id, output_index: 0, content_index: 0, text });
			const done = { ...item, status: "completed", content: [{ type: "output_text", text, annotations: [] }] };
			event("response.output_item.done", { output_index: 0, item: done });
			event("response.completed", { response: { ...base, status: "completed", output: [done], usage: { input_tokens: 40, output_tokens: 12, total_tokens: 52, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } } } });
			res.end();
		});
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	await writeFile(join(home, "config.toml"), `model = "gpt-5.4"\nmodel_provider = "skiff_mock"\nmodel_context_window = 128000\napproval_policy = "on-request"\nsandbox_mode = "read-only"\n[model_providers.skiff_mock]\nname = "Skiff isolated mock"\nbase_url = "http://127.0.0.1:${server.address().port}/v1"\nwire_api = "responses"\nrequires_openai_auth = false\n[analytics]\nenabled = false\n`);
	return { root, home, requests, releaseWaits: () => { for (const finish of held.values()) finish(); held.clear(); }, close: async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); const base = resolve(tmpdir()) + sep; const target = resolve(root); if (!target.startsWith(base) || !target.slice(base.length).startsWith("skiff-codex-test-")) throw new Error("Unexpected fixture cleanup path"); await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } };
}

export function launchCodex(fixture) {
	const executable = process.env.SKIFF_CODEX_PATH || "codex";
	const child = spawn(executable, ["app-server", "--listen", "stdio://"], { cwd: fixture.root, env: { ...process.env, CODEX_HOME: fixture.home }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
	const events = [], pending = new Map(), handlers = new Set(); let seq = 0;
	child.stderr.resume();
	child.on("error", (error) => { for (const p of pending.values()) p.reject(error); });
	createInterface({ input: child.stdout }).on("line", (line) => {
		const event = JSON.parse(line);
		if (event.method) { events.push(event); for (const handler of handlers) handler(event); }
		else if (pending.has(event.id)) { const p = pending.get(event.id); pending.delete(event.id); clearTimeout(p.timer); event.error ? p.reject(new Error(JSON.stringify(event.error))) : p.resolve(event.result); }
	});
	const send = (value) => child.stdin.write(JSON.stringify(value) + "\n");
	const request = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 25000); pending.set(id, { resolve, reject, timer }); send({ id, method, params }); });
	const wait = async (method, predicate = () => true) => { const end = Date.now() + 25000; while (Date.now() < end) { const event = events.find((e) => e.method === method && predicate(e)); if (event) return event; await new Promise((resolve) => setTimeout(resolve, 20)); } throw new Error(`Missing ${method}: ${JSON.stringify(events.map(e => e.method))}`); };
	const stop = async () => { child.stdin.end(); const timeout = setTimeout(() => child.kill(), 3000); if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => child.once("exit", resolve)); clearTimeout(timeout); for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error("Stopped")); } pending.clear(); };
	return { pid: child.pid, request, wait, events, send, stop, onEvent(handler) { handlers.add(handler); return () => handlers.delete(handler); }, async initialize(experimentalApi = false) { await request("initialize", { clientInfo: { name: "skiff_test", version: "0.0.1" }, capabilities: { experimentalApi } }); send({ method: "initialized", params: {} }); } };
}
