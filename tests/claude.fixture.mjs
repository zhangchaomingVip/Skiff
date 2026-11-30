import { createServer } from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";

export async function claudeFixture() {
	const root = await mkdtemp(join(tmpdir(), "skiff-claude-test-"));
	const config = join(root, "config"), cwd = join(root, "workspace");
	await mkdir(config); await mkdir(cwd);
	const requests = [], held = new Set();
	const server = createServer(async (req, res) => {
		let data = ""; for await (const chunk of req) data += chunk;
		const body = data ? JSON.parse(data) : {};
		if (req.url.includes("count_tokens")) { res.writeHead(200, { "content-type": "application/json" }); res.end('{"input_tokens":20}'); return; }
		if (!req.url.includes("/messages")) { res.writeHead(200, { "content-type": "application/json" }); res.end("{}"); return; }
		const route = req.url.split("/")[1];
		requests.push({ route, model: body.model, auth: req.headers.authorization === `Bearer fixture-${route}` || req.headers["x-api-key"] === `fixture-${route}`, staleAuth: typeof req.headers.authorization === "string" && req.headers.authorization !== `Bearer fixture-${route}`, body });
		const last = body.messages?.at(-1), content = typeof last?.content === "string" ? last.content : JSON.stringify(last?.content ?? "");
		if (content.includes("CLAUDE_WAIT") && !content.includes("tool_result")) { held.add(res); res.on("close", () => held.delete(res)); return; }
		let blocks = [{ type: "text", text: "Claude 本地链路验证成功" }];
		if (!content.includes("tool_result") && content.includes("CLAUDE_APPROVAL")) blocks = [{ type: "tool_use", id: `tool_${requests.length}`, name: "Write", input: { file_path: join(cwd, "approved.txt"), content: "approved fixture" } }];
		if (!content.includes("tool_result") && content.includes("CLAUDE_DENY")) blocks = [{ type: "tool_use", id: `tool_${requests.length}`, name: "Write", input: { file_path: join(cwd, "denied.txt"), content: "must not be written" } }];
		if (!content.includes("tool_result") && content.includes("CLAUDE_QUESTION")) blocks = [{ type: "tool_use", id: `tool_${requests.length}`, name: "AskUserQuestion", input: { questions: [{ question: "选择验证颜色？", header: "颜色", options: [{ label: "蓝色", description: "蓝色选项" }, { label: "橙色", description: "橙色选项" }], multiSelect: false }] } }];
		const message = { id: `msg_${requests.length}`, type: "message", role: "assistant", model: body.model, content: blocks, stop_reason: blocks[0].type === "tool_use" ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 20, output_tokens: 8, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
		if (!body.stream) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(message)); return; }
		res.writeHead(200, { "content-type": "text/event-stream" });
		const send = (type, value) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...value })}\n\n`);
		send("message_start", { message: { ...message, content: [], stop_reason: null, usage: { input_tokens: 20, output_tokens: 0 } } });
		blocks.forEach((block, index) => {
			send("content_block_start", { index, content_block: block.type === "text" ? { type: "text", text: "" } : { ...block, input: {} } });
			send("content_block_delta", { index, delta: block.type === "text" ? { type: "text_delta", text: block.text } : { type: "input_json_delta", partial_json: JSON.stringify(block.input) } });
			send("content_block_stop", { index });
		});
		send("message_delta", { delta: { stop_reason: message.stop_reason, stop_sequence: null }, usage: { output_tokens: 8 } }); send("message_stop", {}); res.end();
	});
	await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
	const base = `http://127.0.0.1:${server.address().port}`;
	const configure = async (route, model = route === "a" ? "claude-sonnet-4-6" : "claude-opus-4-6", apiKey = false) => writeFile(join(config, "settings.json"), JSON.stringify({ env: { ANTHROPIC_BASE_URL: `${base}/${route}`, [apiKey ? "ANTHROPIC_API_KEY" : "ANTHROPIC_AUTH_TOKEN"]: `fixture-${route}` }, model, disableAllHooks: true }));
	await configure("a");
	const env = { ...process.env };
	for (const name of Object.keys(env)) if (/^(ANTHROPIC_|CLAUDE_|CLAUDECODE$)/.test(name)) delete env[name];
	Object.assign(env, { CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", ENABLE_CLAUDEAI_MCP_SERVERS: "false" });
	const cli = process.env.SKIFF_CLAUDE_PATH || (process.platform === "win32" ? join(process.env.APPDATA, "npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe") : "claude");
	return { root, cwd, config, env, cli, requests, configure, async close() {
		for (const res of held) res.destroy(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
		if (dirname(resolve(root)) !== resolve(tmpdir()) || !basename(root).startsWith("skiff-claude-test-")) throw Error("Unexpected Claude fixture cleanup target");
		await rm(root, { recursive: true, force: true });
	} };
}

export function launchClaude(fixture) {
	const child = spawn(process.execPath, [resolve("src-tauri/claude-runtime/helper.mjs")], { cwd: fixture.cwd, env: fixture.env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
	child.stderr.resume();
	const events = [], pending = new Map(), listeners = new Set(); let seq = 0;
	createInterface({ input: child.stdout }).on("line", line => {
		const value = JSON.parse(line);
		if (value.method) { events.push(value); for (const listener of listeners) listener(value); }
		else { const request = pending.get(value.id); if (request) { clearTimeout(request.timer); pending.delete(value.id); value.error ? request.reject(Error(value.error.message)) : request.resolve(value.result); } }
	});
	const request = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const timer = setTimeout(() => { pending.delete(id); reject(Error(`Claude ${method} timeout`)); }, 30000); pending.set(id, { resolve, reject, timer }); child.stdin.write(JSON.stringify({ id, method, params }) + "\n"); });
	const wait = (method, after = 0) => new Promise((resolve, reject) => {
		const existing = events.slice(after).find(e => e.method === method); if (existing) return resolve(existing);
		const timer = setTimeout(() => { listeners.delete(listener); reject(Error(`Missing Claude event ${method}`)); }, 30000);
		const listener = event => { if (event.method === method) { clearTimeout(timer); listeners.delete(listener); resolve(event); } }; listeners.add(listener);
	});
	return { events, request, wait, initialize: params => request("initialize", { cwd: fixture.cwd, executable: fixture.cli, ...params }), async stop() {
		for (const value of pending.values()) { clearTimeout(value.timer); value.reject(Error("Stopped")); } pending.clear();
		if (child.exitCode !== null) return;
		const exited = new Promise(resolve => child.once("exit", resolve)); child.stdin.end();
		const timer = setTimeout(() => { if (process.platform === "win32") { try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); } catch {} } else child.kill(); }, 3000);
		await exited; clearTimeout(timer);
	} };
}
