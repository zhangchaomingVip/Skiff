import { query, getSessionMessages } from "./sdk.mjs";
import { createInterface } from "node:readline";
import { randomUUID, createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const emit = (method, params = {}) => process.stdout.write(JSON.stringify({ method, params }) + "\n");
const answer = (id, result) => process.stdout.write(JSON.stringify({ id, result }) + "\n");
// CLI diagnostics can contain credentials. Only curated errors cross this boundary;
// SDK errors pass through with their first line and likely secrets redacted.
const failure = (id, message) => process.stdout.write(JSON.stringify({ id, error: { message } }) + "\n");
const safeReason = error => String(error?.message ?? error).split("\n")[0].slice(0, 300)
	.replace(/sk-ant-[\w-]+|Bearer\s+\S+|[A-Za-z0-9+/=_-]{40,}/g, "[已脱敏]");
// An uncaught error kills the process before the SDK reports anything; report the
// reason on the disconnected event so the UI shows why the connection died.
const crashSummary = error => {
	const frames = String(error?.stack ?? "").split("\n").filter(line => line.includes(" at "))
		.slice(0, 2).map(line => { const match = line.match(/([^\\/\s]+\.mjs):(\d+):\d+/); return match ? `${match[1]}:${match[2]}` : line.trim().replace(/^at\s+/, "").slice(0, 60); })
		.join(" <- ");
	const reason = safeReason(error);
	return frames ? `${reason} @ ${frames}` : reason;
};
let crashed = false;
const crashOut = error => {
	if (crashed || shuttingDown) return; crashed = true;
	const summary = crashSummary(error);
	process.stderr.write(`[helper error] ${error?.stack ?? error}\n`);
	emit("disconnected", { message: `Claude 连接中断（${summary}），请重新连接。` });
	setTimeout(() => process.exit(1), 300);
};
process.on("uncaughtException", crashOut);
process.on("unhandledRejection", crashOut);
let runtime, input, initialized, sessionId, hasHistory = false, busy = false, interrupted = false;
let options, selection = {}, fingerprint, catalog = [], currentModel, currentEffort, serial = Promise.resolve();
let epoch = 0, shuttingDown = false;
const approvals = new Map();
const inheritedConfigKeys = new Set();
const levels = ["low", "medium", "high", "xhigh", "max"];
// total_cost_usd is cumulative for the lifetime of the query() object; reset
// alongside it so each turn's delta reflects only that turn's own cost.
let costBaselineUsd = 0;
const safeSelection = value => ({
	...(typeof value?.model === "string" && value.model.trim() ? { model: value.model.trim() } : {}),
	...(levels.includes(value?.effort) ? { effort: value.effort } : {}),
});

function queue() {
	let wake, done = false;
	const pending = [];
	return {
		push(value) { if (wake) { const notify = wake; wake = undefined; notify({ value, done: false }); } else pending.push(value); },
		end() { done = true; wake?.({ done: true }); wake = undefined; },
		[Symbol.asyncIterator]() { return this; },
		next() { if (pending.length) return Promise.resolve({ value: pending.shift(), done: false }); if (done) return Promise.resolve({ done: true }); return new Promise(resolve => { wake = resolve; }); },
	};
}

async function configState() {
	// Hash only; never project settings.env or secrets to the UI or SDK flag settings.
	const files = [join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json")];
	const parents = [];
	for (let dir = resolve(options.cwd);; dir = dirname(dir)) { parents.unshift(dir); if (dirname(dir) === dir) break; }
	for (const dir of parents) files.push(join(dir, ".claude", "settings.json"), join(dir, ".claude", "settings.local.json"));
	const hash = createHash("sha256");
	for (const file of files) { try { hash.update(file).update(await readFile(file)); } catch (error) { if (error.code !== "ENOENT") throw new Error("无法读取 Claude 配置，请检查文件权限。"); } }
	return hash.digest("hex");
}

function snapshot() {
	return { sessionId: hasHistory ? sessionId : undefined, selection, models: catalog, model: currentModel, effort: currentEffort };
}

function cancelApprovals() {
	for (const [id, pending] of approvals) { pending.resolve({ behavior: "deny", message: "User cancelled the request." }); emit("dialog/closed", { id }); }
	approvals.clear();
}

async function permission(toolName, toolInput, context) {
	if (context.signal.aborted || shuttingDown) return { behavior: "deny", message: "Session closed." };
	const id = randomUUID();
	return new Promise(resolve => {
		const abort = () => { approvals.delete(id); emit("dialog/closed", { id }); resolve({ behavior: "deny", message: "User cancelled the request." }); };
		const finish = result => { context.signal.removeEventListener("abort", abort); resolve(result); };
		approvals.set(id, { resolve: finish, toolName, toolInput });
		context.signal.addEventListener("abort", abort, { once: true });
		emit("dialog", { id, toolName, input: toolInput });
	});
}

async function closeQuery() {
	epoch++; cancelApprovals(); input?.end(); runtime?.close();
	runtime = undefined; input = undefined;
}

async function openQuery() {
	await closeQuery();
	const generation = epoch;
	costBaselineUsd = 0;
	input = queue();
	const env = { ...process.env };
	// A terminal can export the same key CC Switch wrote to settings. Once the
	// file owns that value, removing it must not resurrect the terminal's old key.
	for (const key of inheritedConfigKeys) delete env[key];
	for (const key of ["CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_HOST_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_EFFORT", "CLAUDE_AGENT_SDK_VERSION"]) delete env[key];
	const q = query({ prompt: input, options: {
		pathToClaudeCodeExecutable: options.executable,
		cwd: options.cwd, env, settingSources: ["user", "project", "local"],
		systemPrompt: { type: "preset", preset: "claude_code" },
		...(hasHistory ? { resume: sessionId } : { sessionId }),
		...(selection.model ? { model: selection.model } : {}),
		...(selection.effort ? { effort: selection.effort } : {}),
		includePartialMessages: true, permissionMode: "default", canUseTool: permission,
		stderr: () => {},
	} });
	runtime = q;
	void (async () => {
		try {
			for await (const message of q) {
				if (generation !== epoch || shuttingDown) return;
				if (message.type === "system" && message.subtype === "init") {
					currentModel = message.model; emit("snapshot", snapshot());
				} else if (["assistant", "user", "stream_event"].includes(message.type)) {
					// No account/config/init payload is sent to the WebView.
					emit("sdk", { message });
				} else if (message.type === "result") {
					busy = false; cancelApprovals(); hasHistory = true;
					// SDK iterators can terminate after an interrupted/error result. Resume a
					// fresh query on the next send instead of writing to that ended iterator.
					if (interrupted || message.is_error) await closeQuery();
					// total_cost_usd is cumulative for this query()'s lifetime; report
					// only this turn's own share so a settling assistant message never
					// double-counts earlier turns in the same session.
					const turnCostUsd = typeof message.total_cost_usd === "number" ? Math.max(0, message.total_cost_usd - costBaselineUsd) : undefined;
					if (typeof message.total_cost_usd === "number") costBaselineUsd = message.total_cost_usd;
					emit("result", { interrupted, message: { type: "result", subtype: message.subtype, is_error: message.is_error, usage: message.usage, modelUsage: message.modelUsage, duration_ms: message.duration_ms, total_cost_usd: message.total_cost_usd, turnCostUsd } });
					emit("snapshot", snapshot());
				}
			}
			if (generation === epoch && !shuttingDown) emit("disconnected", { message: "Claude 连接已结束，请重新连接。" });
		} catch (error) {
			process.stderr.write(`[query error] ${error?.stack ?? error}\n`);
			if (generation === epoch && !shuttingDown) { busy = false; cancelApprovals(); emit("disconnected", { message: `Claude 连接中断（${safeReason(error)}），请检查后重新连接。` }); }
		}
	})();
	const init = await q.initializationResult();
	catalog = (init.models ?? []).map(model => ({ id: model.value, name: model.displayName, thinkingLevels: model.supportedEffortLevels ?? [], defaultThinkingLevel: undefined }));
	// Read the CLI's effective settings so project/managed precedence stays native.
	const settings = typeof q.getSettings === "function" ? await q.getSettings() : undefined;
	const effective = settings?.effective ?? {};
	for (const [key, value] of Object.entries(effective.env ?? {})) if (key.startsWith("ANTHROPIC_") && process.env[key] === value) inheritedConfigKeys.add(key);
	const configured = effective.model || effective.env?.ANTHROPIC_MODEL;
	currentModel = selection.model || (typeof configured === "string" ? configured : "default");
	currentEffort = selection.effort || effective.modelSettings?.[currentModel]?.effortLevel || effective.effortLevel;
	if (!selection.model) await q.setModel(typeof configured === "string" ? configured : undefined);
	fingerprint = await configState();
	emit("snapshot", snapshot());
}

async function refresh() {
	if (busy) throw new Error("请等待当前回复结束后调整模型。");
	if (!runtime || await configState() !== fingerprint) await openQuery();
	return snapshot();
}

async function handle(method, params) {
	if (method === "history") {
		if (typeof params.sessionId !== "string" || !/^[\da-f-]{36}$/i.test(params.sessionId) || typeof params.cwd !== "string") throw new Error("Claude 会话引用无效。");
		return getSessionMessages(params.sessionId, { dir: params.cwd });
	}
	if (method === "initialize") {
		if (initialized) throw new Error("Claude 已初始化。");
		if (typeof params.cwd !== "string" || typeof params.executable !== "string" || !(await stat(params.cwd)).isDirectory()) throw new Error("Claude 启动参数无效。");
		options = params; selection = safeSelection(params.selection);
		sessionId = typeof params.sessionId === "string" && /^[\da-f-]{36}$/i.test(params.sessionId) ? params.sessionId : randomUUID();
		hasHistory = !!params.sessionId;
		let history = [];
		if (hasHistory) {
			history = await getSessionMessages(sessionId, { dir: options.cwd, includeSystemMessages: false });
			if (!history.length) throw new Error("未找到 Claude 会话历史，请检查项目目录和 CLAUDE_CONFIG_DIR。");
		}
		await openQuery(); initialized = true;
		return { ...snapshot(), history };
	}
	if (!initialized) throw new Error("Claude 尚未连接。");
	if (method === "refresh") return refresh();
	if (method === "select") {
		if (busy) throw new Error("请等待当前回复结束后调整模型。");
		selection = safeSelection(params.selection); await openQuery(); return snapshot();
	}
	if (method === "prompt") {
		if (busy) throw new Error("Claude 正在回复，请稍后发送。");
		if (typeof params.text !== "string" || !params.text.trim()) throw new Error("消息不能为空。");
		await refresh();
		const content = [{ type: "text", text: params.text }];
		for (const image of params.images ?? []) {
			if (!["image/png", "image/jpeg", "image/gif", "image/webp"].includes(image.mimeType) || typeof image.data !== "string") throw new Error("不支持的图片格式。");
			content.push({ type: "image", source: { type: "base64", media_type: image.mimeType, data: image.data } });
		}
		busy = true; interrupted = false; hasHistory = true;
		const message = { type: "user", uuid: randomUUID(), session_id: sessionId, parent_tool_use_id: null, message: { role: "user", content } };
		emit("turn/started", { message }); emit("snapshot", snapshot()); input.push(message);
		return { accepted: true };
	}
	if (method === "interrupt") { if (busy) { interrupted = true; cancelApprovals(); await runtime.interrupt(); } return {}; }
	if (method === "reply") {
		const pending = approvals.get(params.id);
		if (!pending) throw new Error("该请求已结束。");
		const reply = params.reply ?? {};
		if (reply.cancelled || reply.confirmed === false) pending.resolve({ behavior: "deny", message: "User declined the request." });
		else if (pending.toolName === "AskUserQuestion") {
			const answers = {};
			for (const [index, question] of (pending.toolInput.questions ?? []).entries()) answers[question.question] = (reply.answers?.[String(index)]?.answers ?? []).join(", ");
			pending.resolve({ behavior: "allow", updatedInput: { ...pending.toolInput, answers } });
		} else if (reply.confirmed === true) pending.resolve({ behavior: "allow", updatedInput: pending.toolInput });
		else throw new Error("无效的审批回答。");
		approvals.delete(params.id); emit("dialog/closed", { id: params.id }); return {};
	}
	throw new Error("不支持的 Claude 操作。");
}

const reader = createInterface({ input: process.stdin, crlfDelay: Infinity });
reader.on("line", line => {
	let request; try { request = JSON.parse(line); } catch { return; }
	const run = async () => {
		try { answer(request.id, await handle(request.method, request.params ?? {})); }
		catch (error) { process.stderr.write(`[helper error] ${error?.stack ?? error}\n`); failure(request.id, /^[\u3400-\u9fff]/.test(error.message) ? error.message : `Claude 操作失败（${safeReason(error)}），请检查后重新连接。`); }
	};
	if (["interrupt", "reply"].includes(request.method)) void run();
	else serial = serial.then(run, run);
});
async function shutdown() { if (shuttingDown) return; shuttingDown = true; await closeQuery(); process.exit(0); }
reader.on("close", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
