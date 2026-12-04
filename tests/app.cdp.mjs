// CDP 全链路验证：附身真实桌面窗口（WebView2），一次跑通 UI → Tauri IPC → Rust → pi → provider。
// 用法：node tests/app.cdp.mjs
// 会话统计专项：node tests/app.cdp.mjs --statistics（真实 pi 用量及本地生成记录）
// 模型切换专项：node tests/app.cdp.mjs --model-picker（跳过附件、航行台性能持久化和 Git 用例）
// 应用更新专项：node tests/app.cdp.mjs --harness-updates（只读查询 npm 最新版，不执行升级）
//
// 与 `pi.integration.mjs` 同样的思路：临时 agent 目录 + 本地 mock OpenAI 服务，
// 模型请求不出本机、不消耗 token、不触碰 ~/.pi 下的真实会话与配置；应用更新专项会查询 npm。区别在于这里
// 连 UI 与 Rust 桥接一起验证：脚本自动拉起 `npm run tauri -- dev`，注入
// CDP 远程调试端口，通过 localStorage 预置工程列表（绕开原生目录选择框），
// 在真实窗口里发送一条消息并断言流式回复渲染到 DOM。
//
// 前置：`npm i --prefix .playwright-cli playwright-core`（只需要 core，不下载浏览器）；
// 1420 与 9222 端口空闲；截图与 dev 日志写入 dist/。
import { spawn, execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, mkdir, copyFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { SKIFF_PREAMBLE } from "../src-tauri/src/pi_extensions/system_prompt.js";
import { verifyGitTree } from "./git-tree.cdp.mjs";
import { verifyGitCommit } from "./git-commit.cdp.mjs";
import { verifyFileContextMenu } from "./file-context-menu.cdp.mjs";
import { verifyFileTreeRefresh } from "./file-tree-refresh.cdp.mjs";
import { verifyProviderModels } from "./provider-models.cdp.mjs";
import { verifyDraftAttachments } from "./draft-attachments.cdp.mjs";
import { verifyToolResultsAndRetries } from "./retry.cdp.mjs";
import { verifyNativeBrowser, verifyNativeBrowserShutdown } from "./browser-native.cdp.mjs";
import { createBrowserToolScenario, verifyBrowserTools } from "./browser-tools.cdp.mjs";
import { createLifecycleScenario, verifyBrowserLifecycle } from "./browser-lifecycle.cdp.mjs";
import { createImageGenerationScenario, verifyImageGeneration } from "./image-generation.cdp.mjs";
import { createVideoGenerationScenario, verifyVideoGeneration } from "./video-generation.cdp.mjs";
import { verifyWorkspaceModes } from "./workspace-modes.cdp.mjs";
import { seedSessionStatistics, verifySessionStatistics } from "./session-statistics.cdp.mjs";
import { testImage } from "./imageFixture.mjs";
import { createSharedConnectionScenario, verifySharedConnections } from "./shared-connections.cdp.mjs";
import { retiredPromptMarker, verifyReadOnlyPrompt } from "./readonly-prompt.cdp.mjs";

import { claudeFixture } from "./claude.fixture.mjs";
import { verifyClaude } from "./claude.cdp.mjs";
import { codexFixture } from "./codex.fixture.mjs";
import { verifyCodex } from "./codex.cdp.mjs";
import { verifyCodexPermissions } from "./codex-permissions.cdp.mjs";
import { verifyHarnessUpdates } from "./harness-updates.cdp.mjs";
const occupied = await fetch("http://127.0.0.1:9222/json/version").then(response => response.ok).catch(() => false);
if (occupied) throw new Error("CDP 9222 已被占用；未启动或连接任何桌面进程。请先结束占用该端口的测试。 ");
const claudeOnly = process.argv.includes("--claude");
const claudeScenario = claudeOnly ? await claudeFixture() : undefined;
const permissionsOnly = process.argv.includes("--permissions");
const codexOnly = process.argv.includes("--codex") || permissionsOnly;
const codexScenario = codexOnly ? await codexFixture() : undefined;
const CDP_PORT = 9222;
const modelPickerOnly = process.argv.includes("--model-picker");
const harnessUpdatesOnly = process.argv.includes("--harness-updates");
const statisticsOnly = process.argv.includes("--statistics");
const imagesOnly = process.argv.includes("--images");
const videosOnly = process.argv.includes("--videos");
const readOnlyPrompt = process.argv.includes("--readonly-prompt");
const sharedConnectionsOnly = process.argv.includes("--shared-connections");
const sharedConnectionScenario = createSharedConnectionScenario();
const videoScenario = createVideoGenerationScenario();
const imageScenario = createImageGenerationScenario();
const retryOnly = process.argv.includes("--retry");
const browserToolsOnly = process.argv.includes("--browser-tools");
const browserLifecycleOnly = process.argv.includes("--browser-lifecycle");
const browserOnly = process.argv.includes("--browser") || browserToolsOnly || browserLifecycleOnly;
const appOrigin = process.env.SKIFF_CDP_RELEASE === "1" ? "http://tauri.localhost" : "http://localhost:1420";
const MODEL_ID = "skiff-cdp-test";
const REPLY = "CDP 全链路验证成功：UI → Tauri IPC → Rust → pi → 本地 mock 模型。";
const repoRoot = process.cwd();
const artifacts = join(repoRoot, "dist");
await mkdir(artifacts, { recursive: true });

const require = createRequire(import.meta.url);
// playwright-core 固定装在 .playwright-cli/node_modules（不入库，见 .gitignore）。
// 只用来 connectOverCDP 附身已有 WebView2，不需要浏览器内核，所以不放进根依赖。
function loadPlaywright() {
	try { return require(join(repoRoot, ".playwright-cli/node_modules/playwright-core")); }
	catch {
		throw new Error("缺少 Playwright：在项目根运行 `npm i --prefix .playwright-cli playwright-core`。");
	}
}
const { chromium } = loadPlaywright();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- 本地 mock provider（与 pi.integration.mjs 相同的 SSE 形状）----------------
const requests = [];
const browserScenario = browserLifecycleOnly ? await createLifecycleScenario(MODEL_ID) : browserToolsOnly ? await createBrowserToolScenario(MODEL_ID) : undefined;
let retryScenario;
let scenarioRequests = 0;
const server = createServer((request, response) => {
	if (sharedConnectionsOnly && sharedConnectionScenario.handle(request, response)) return;
	if (imageScenario.handle(request, response)) return;
	if (videoScenario.handle(request, response)) return;
	const send = (status, body) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(body); };
	if (request.method === "GET" && request.url === "/v1/models") return send(200, JSON.stringify({ data: [{ id: MODEL_ID }, { id: "provider-private-alias", vision: true, tools: false, reasoning: false, context_window: 64000, max_output_tokens: 2048 }] }));
	if (request.method === "POST" && request.url === "/v1/chat/completions") {
		let body = "";
		request.on("data", (chunk) => { body += chunk; });
		request.on("end", async () => {
			try {
				const parsed = JSON.parse(body);
				const systemText = (parsed.messages ?? []).filter((message) => message.role === "system" || message.role === "developer")
					.map((message) => typeof message.content === "string" ? message.content : (message.content ?? []).map((part) => part.text ?? "").join("\n")).join("\n");
				requests.push({ model: parsed.model, messageCount: parsed.messages?.length ?? 0, systemText, authorization: request.headers.authorization, payload: parsed });
				if (browserScenario?.handle(parsed, response)) return;
				if (retryScenario === "failure") return send(503, JSON.stringify({ error: { message: "No available workers (all circuits open or unhealthy)", type: "Service Unavailable", code: "no_available_workers", request_id: "cdp-retry-request" } }));
				if (retryScenario === "tools") {
					const step = scenarioRequests++;
					response.writeHead(200, { "Content-Type": "text/event-stream" });
					const delta = step < 2 ? { tool_calls: [{ index: 0, id: "bash:44", type: "function", function: { name: "bash", arguments: JSON.stringify({ command: `echo cdp-tool-${step + 1}` }) } }] } : { content: "CDP 重复工具 ID 验证完成" };
					for (const choice of [{ index: 0, delta, finish_reason: null }, { index: 0, delta: {}, finish_reason: step < 2 ? "tool_calls" : "stop" }]) response.write(`data: ${JSON.stringify({ id: "cdp-tools", object: "chat.completion.chunk", model: MODEL_ID, choices: [choice] })}\n\n`);
					response.end("data: [DONE]\n\n"); return;
				}
				if (parsed.model === "test-html") {
					response.writeHead(200, { "Content-Type": "text/html" });
					response.end("<!doctype html><html>Provider website</html>"); return;
				}
				if (parsed.model === "test-empty") return send(200, JSON.stringify({ choices: [{ message: { role: "assistant", content: "" }, finish_reason: "stop" }] }));
				if (parsed.model === "test-error") return send(200, JSON.stringify({ error: { message: "upstream failed" } }));
				const designPrompt = (parsed.messages ?? []).some((message) => message.role === "user" && JSON.stringify(message.content).includes("CDP Code 图片归档"));
				if (imagesOnly && designPrompt && !(parsed.messages ?? []).some((message) => message.role === "tool" && message.tool_call_id === "design-image-write")) {
					const command = `node -e "const fs=require('fs');fs.mkdirSync('assets',{recursive:true});fs.writeFileSync('assets/code-generated.png',Buffer.from('${testImage().toString("base64")}','base64'))"`;
					response.writeHead(200, { "Content-Type": "text/event-stream" });
					for (const choice of [{ index: 0, delta: { tool_calls: [{ index: 0, id: "design-image-write", type: "function", function: { name: "bash", arguments: JSON.stringify({ command }) } }] }, finish_reason: null }, { index: 0, delta: {}, finish_reason: "tool_calls" }]) response.write(`data: ${JSON.stringify({ id: "design-image", object: "chat.completion.chunk", model: MODEL_ID, choices: [choice] })}\n\n`);
					response.end("data: [DONE]\n\n"); return;
				}
				if (!parsed.stream) return send(200, JSON.stringify({ choices: [{ message: { role: "assistant", content: parsed.model === MODEL_ID ? REPLY : "OK" }, finish_reason: "stop" }], usage: { prompt_tokens: 12, completion_tokens: 20, total_tokens: 32 } }));
				response.writeHead(200, { "Content-Type": "text/event-stream" });
				const base = { id: "cdp-verify", object: "chat.completion.chunk", created: 0, model: MODEL_ID };
				for (const chunk of [
					{ choices: [{ index: 0, delta: { role: "assistant", content: REPLY }, finish_reason: null }] },
					{ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
					{ choices: [], usage: { prompt_tokens: 12, completion_tokens: 20, total_tokens: 32 } },
				]) {
					response.write(`data: ${JSON.stringify({ ...base, ...chunk })}\n\n`);
					await sleep(30);
				}
				response.end("data: [DONE]\n\n");
			} catch (error) { send(500, String(error)); }
		});
		return;
	}
	send(404, "{}");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const mockPort = server.address().port;

// --- 临时 agent 目录：只预置 Skiff 自己的中继配置，投影由 prepare_runtime 完成 --
const root = await mkdtemp(join(tmpdir(), "skiff-cdp-"));
const agentDir = join(root, "agent");
await mkdir(agentDir);
const providerConfig = {
	version: 7,
	relays: [{
		id: "local-mock",
		name: "CDP 本地验证",
		baseUrl: `http://127.0.0.1:${mockPort}/v1`,
		apiKey: "dummy-local-key",
		protocol: "openai",
		timeoutSeconds: 60,
		enabled: true,
		billingAccountId: "",
		excludedModelIds: [],
		models: [{
			modelId: MODEL_ID, alias: "cdp-test", inputCost: statisticsOnly ? 30 : 0, outputCost: statisticsOnly ? 60 : 0,
			cacheReadCost: 0, cacheWriteCost: 0, currency: "CNY", maxTokens: 8192, contextWindow: 128000,
			enabled: true, streaming: true, tools: true, reasoning: false, vision: browserToolsOnly,
			thinkingLevels: ["minimal", "low", "medium", "high"],
		}],
	}],
	usdCnyRate: 7.2,
};
if (codexOnly || claudeOnly) providerConfig.relays = [];
await writeFile(join(agentDir, "skiff-families.json"), JSON.stringify(providerConfig, null, "\t"));
if (retryOnly) await writeFile(join(agentDir, "settings.json"), JSON.stringify({ retry: { enabled: true, maxRetries: 5, baseDelayMs: 250, maxAgentDelayMs: 1000, provider: { maxRetries: 0 } } }));

// --- 拉起桌面 dev 实例（CDP 调试端口 + 临时数据目录）----------------------------
const env = { ...(claudeScenario?.env ?? process.env), ...(claudeScenario ? { SKIFF_CLAUDE_PATH: claudeScenario.cli } : {}), ...(codexScenario ? { CODEX_HOME: codexScenario.home } : {}), PI_CODING_AGENT_DIR: agentDir, SKIFF_USAGE_DIR: join(root, "codex-usage"), SKIFF_GENERATION_DIR: join(root, "generation"), SKIFF_BROWSER_DATA_DIR: join(root, "browsers"), WEBVIEW2_USER_DATA_FOLDER: join(root, "webview"), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT} --enable-automation` };
// Optional already-built debug binary, for verification while a developer's
// Vite/Tauri instance owns port 1420. Copy it and isolate WebView2 storage so
// neither its executable nor its workspace can be affected by this run.
let executable;
if (process.env.SKIFF_CDP_BINARY) {
	executable = join(root, "skiff-cdp.exe");
	await copyFile(process.env.SKIFF_CDP_BINARY, executable);
}
let dev = executable ? spawn(executable, [], { cwd: repoRoot, env }) : spawn("cmd.exe", ["/c", "npm run tauri -- dev"], { cwd: repoRoot, env });
const devLog = [];
let devExit;
const observeDesktop = (process) => {
	process.stdout.on("data", (chunk) => devLog.push(chunk));
	process.stderr.on("data", (chunk) => devLog.push(chunk));
	process.on("exit", (code, signal) => { if (process === dev) devExit = `${code ?? signal}`; });
};
observeDesktop(dev);

const writeArtifacts = async () => {
	await writeFile(join(artifacts, "cdp-dev.log"), devLog.join("")).catch(() => {});
};
const cleanup = async () => {
	try {
		if (dev.exitCode === null && dev.signalCode === null) await new Promise((resolve) => { execFile("taskkill", ["/PID", String(dev.pid), "/T", "/F"], () => resolve()); });
		server.close();
		await codexScenario?.close();
		await claudeScenario?.close();
		browserScenario?.close();
		await rm(root, { recursive: true, force: true }).catch(() => {});
	} finally { await writeArtifacts(); }
};

let browser;
let page;
let storageSnapshot;
try {
	// 等待 CDP 端点：包含首次 cargo 增量编译的时间。
	const cdpUrl = `http://127.0.0.1:${CDP_PORT}`;
	const cdpDeadline = Date.now() + 15 * 60_000;
	let waited = 0;
	while (true) {
		try { if ((await fetch(`${cdpUrl}/json/version`)).ok) break; } catch {}
		if (devExit !== undefined) throw new Error(`桌面进程已退出（${devExit}）：\n${devLog.join("").slice(-2000)}`);
		if (Date.now() > cdpDeadline) throw new Error(`等待 CDP 端点超时（15 分钟）。dev 日志尾部：\n${devLog.join("").slice(-2000)}`);
		await sleep(800);
		waited += 0.8;
		if (Math.round(waited) % 30 === 0) console.log(`仍在等待桌面窗口（已等 ${Math.round(waited)}s）…`);
	}
	console.log("CDP 端点已就绪，正在附身窗口…");

	browser = await chromium.connectOverCDP(cdpUrl);
	if (claudeOnly || codexOnly || browserOnly || imagesOnly || videosOnly || statisticsOnly || sharedConnectionsOnly || readOnlyPrompt || harnessUpdatesOnly) {
		const diagnostic = await browser.newBrowserCDPSession();
		const { arguments: browserArguments } = await diagnostic.send("Browser.getBrowserCommandLine");
		const profileArgument = browserArguments.find((argument) => argument.startsWith("--user-data-dir="));
		assert.ok(profileArgument && profileArgument.toLowerCase().includes(root.toLowerCase()), "Browser test must use the temporary WebView2 profile before touching storage");
		await diagnostic.detach();
		console.log("已核对 WebView2 实际命令行：数据目录位于本次测试临时目录。");
	}
	const context = browser.contexts()[0];
	if (!context) throw new Error("CDP 已连接但没有任何浏览器上下文。");
	const pageDeadline = Date.now() + 60_000;
	while (!context.pages().some((page) => page.url().startsWith(appOrigin))) {
		if (Date.now() > pageDeadline) throw new Error(`未找到应用页面，现有页面：${context.pages().map((page) => page.url()).join(", ")}`);
		await sleep(500);
	}
	page = context.pages().find((candidate) => candidate.url().startsWith(appOrigin));
	const pageErrors = [];
	page.on("pageerror", (error) => pageErrors.push(String(error)));
	const actualAgentDir = await page.evaluate(async () => (await window.__TAURI_INTERNALS__.invoke("get_pi_auth_status")).agent_dir);
	assert.equal(actualAgentDir?.replaceAll("\\", "/").toLowerCase(), agentDir.replaceAll("\\", "/").toLowerCase(), "The desktop must honour the isolated PI_CODING_AGENT_DIR before seeding or sending");

	// 使用临时 WebView2 profile，同时保留快照/还原保护。
	// 草稿包含 IndexedDB 实体，仅备份 localStorage 不足以隔离附件测试。
	storageSnapshot = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
	await writeFile(join(artifacts, "cdp-localstorage-backup.json"), JSON.stringify(storageSnapshot, null, "\t")).catch(() => {});
	console.log(`已快照 ${Object.keys(storageSnapshot).length} 个 localStorage 键，退出时会还原`);

	// 预置工程与聊天，再重载，让应用带着工作区启动。
	const seed = {
		version: 1,
		projects: [{ id: "p-cdp", name: "Skiff 源码", path: claudeScenario?.cwd ?? codexScenario?.root ?? repoRoot }],
		chats: [{ id: "c-cdp", ...(claudeOnly ? { engine: "claude" } : codexOnly ? { engine: "codex" } : {}), projectId: "p-cdp", title: "CDP 全链路验证", createdAt: Date.now(), updatedAt: Date.now(), hasMessages: false }],
		activeId: "c-cdp",
	};
	if (statisticsOnly) await seedSessionStatistics(root, agentDir, seed);
	await page.evaluate(({ value, retiredPromptMarker }) => {
		localStorage.setItem("skiff.language.v1", "zh-CN");
		localStorage.setItem("skiff.workspace.v1", JSON.stringify(value));
		localStorage.setItem("skiff.prompt.append", retiredPromptMarker);
	}, { value: seed, retiredPromptMarker });
	await page.reload({ waitUntil: "domcontentloaded" });

	// Empty Codex conversations use Codex configuration without a Skiff relay.
	if (!codexOnly && !claudeOnly) {
	// 空会话直接进入聊天视图，通过模型选择器选择测试模型后开始。
	await page.waitForSelector(".composer-input", { timeout: 60_000 });
	try {
		await page.waitForFunction(() => !document.querySelector(".model-trigger")?.disabled, undefined, { timeout: 120_000 });
	} catch (error) {
		throw new Error(`模型选择器未就绪：${error.message.split("\n")[0]}。页面文本：\n${(await page.evaluate(() => document.body.innerText)).slice(0, 800)}`);
	}
	await page.getByRole("button", { name: "选择模型", exact: true }).click();
	await page.getByRole("button", { name: "更多模型…", exact: true }).click();
	await page.getByRole("option", { name: new RegExp(`${MODEL_ID}$`) }).click();
	await page.waitForFunction((modelId) => {
		const value = JSON.parse(localStorage.getItem("skiff.workspace.v1"));
		const chat = value.chats.find((item) => item.id === value.activeId);
		return chat.selectedModel?.id === modelId;
	}, MODEL_ID);
	await page.keyboard.press("Escape");
	console.log("已在模型选择器选择测试模型，等待聊天视图…");
	}

	await page.waitForSelector(".composer-input", { timeout: 60_000 });
	if (claudeOnly) {
		await verifyClaude(page, claudeScenario, artifacts);
		assert.deepEqual(pageErrors, []);
	} else if (codexOnly) {
		if (permissionsOnly) await verifyCodexPermissions(page, codexScenario, artifacts);
		else await verifyCodex(page, codexScenario, artifacts);
		assert.deepEqual(pageErrors, []);
	} else if (harnessUpdatesOnly) {
		await page.fill(".composer-input", "验证应用版本设置前的普通聊天。");
		await page.click(".send-btn");
		await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90000 });
		assert.ok(requests.length > 0, "Real pi still reaches the local provider");
		await verifyHarnessUpdates(page, artifacts);
		assert.deepEqual(pageErrors, []);
	} else if (sharedConnectionsOnly) {
		await page.fill(".composer-input", "验证共用连接前的普通聊天。");
		await page.click(".send-btn");
		await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90000 });
		assert.ok(requests.length > 0, "Real pi still reaches the local provider");
		await verifySharedConnections(page, sharedConnectionScenario, `http://127.0.0.1:${mockPort}`, join(root, "generation"), artifacts);
		assert.deepEqual(pageErrors, []);
	} else if (readOnlyPrompt) {
		await page.fill(".composer-input", "验证默认指令。");
		await page.click(".send-btn");
		await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90000 });
		await verifyReadOnlyPrompt(page, requests, REPLY, artifacts);
		assert.deepEqual(pageErrors, []);
	} else if (videosOnly || imagesOnly) {
		if (videosOnly) page = await verifyVideoGeneration(page, videoScenario, `http://127.0.0.1:${mockPort}/v1`, join(root, "generation"), artifacts, async () => {
			await new Promise((resolve) => { execFile("taskkill", ["/PID", String(dev.pid), "/T", "/F"], () => resolve()); });
			await browser.close().catch(() => {});
			devExit = undefined;
			dev = executable ? spawn(executable, [], { cwd: repoRoot, env }) : spawn("cmd.exe", ["/c", "npm run tauri -- dev"], { cwd: repoRoot, env });
			observeDesktop(dev);
			const deadline = Date.now() + 120000;
			while (true) {
				if (devExit !== undefined) throw new Error(`Restarted desktop exited: ${devExit}`);
				try { if ((await fetch("http://127.0.0.1:9222/json/version")).ok) break; } catch {}
				if (Date.now() > deadline) throw new Error("Restarted desktop CDP timeout");
				await sleep(500);
			}
			browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
			const diagnostic = await browser.newBrowserCDPSession();
			const { arguments: args } = await diagnostic.send("Browser.getBrowserCommandLine");
			assert.ok(args.some((arg) => arg.startsWith("--user-data-dir=") && arg.toLowerCase().includes(root.toLowerCase())), "Restart must retain isolated profile");
			page = browser.contexts()[0].pages()[0] ?? await browser.contexts()[0].waitForEvent("page");
			page.on("pageerror", (error) => pageErrors.push(String(error)));
			return page;
		});
		if (imagesOnly) { await verifyImageGeneration(page, imageScenario, `http://127.0.0.1:${mockPort}/v1`, join(root, "generation"), artifacts); await verifyWorkspaceModes(page, join(root, "generation"), artifacts, MODEL_ID); }
		// Reloading an empty conversation stays in the chat view; the model stays
		// selected on the active chat, so the ordinary pi flow can resume directly.
		await page.waitForSelector(".composer-input", { timeout: 60_000 });
		await page.fill(".composer-input", "创作后验证普通聊天。");
		await page.click(".send-btn");
		await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90000 });
		assert.ok(requests.length > 0, "Ordinary pi chat remains functional after media generation");
		assert.deepEqual(pageErrors, []);
	} else if (browserOnly) {
		if (browserToolsOnly) await verifyBrowserTools(page, browserScenario, requests, artifacts);
		if (browserLifecycleOnly) await verifyBrowserLifecycle(page, browserScenario, requests, artifacts, root);
		await verifyNativeBrowser(page);
		await page.fill(".composer-input", "浏览器服务关闭后验证普通聊天。");
		await page.click(".send-btn");
		await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90000 });
		assert.ok(requests.length > 0, "Ordinary pi chat remains functional");
		assert.deepEqual(pageErrors, []);
	} else if (retryOnly) {
		await verifyToolResultsAndRetries(page, (scenario) => { retryScenario = scenario; scenarioRequests = 0; }, requests, artifacts);
		assert.deepEqual(pageErrors, [], "No uncaught errors during tools and retry verification");
	} else {
	if (!modelPickerOnly && !statisticsOnly) await verifyDraftAttachments(page);
	await page.fill(".composer-input", "请原样回复一句话，用于验证链路。");
	await page.click(".send-btn", { timeout: 60_000 });
	console.log("消息已发送，等待 pi 经由本地 mock 返回流式回复…");

	await page.waitForFunction((reply) => document.body.innerText.includes(reply), REPLY, { timeout: 90_000 });
	await sleep(500);
	const shotPath = join(artifacts, "cdp-verify.png");
	await page.screenshot({ path: shotPath });

	if (!requests.length) throw new Error("UI 渲染了回复，但本地 mock 没有收到请求，链路不完整。");
	if (requests[0].model !== MODEL_ID) throw new Error(`pi 请求了错误的模型：${requests[0].model}`);
	assert.ok(requests[0].systemText.includes(SKIFF_PREAMBLE), "Built-in identity must reach the provider while retired preferences are ignored");
	if (process.argv.includes("--i18n")) {
		const requestCount = requests.length;
		await page.fill(".composer-input", "保留输入 / keep draft");
		await page.waitForFunction(() => JSON.parse(localStorage.getItem("skiff.workspace.v1")).chats.find(chat => chat.id === "c-cdp").hasDraft === true);
		const catalogue = await page.evaluate(() => localStorage.getItem("skiff.workspace.v1"));
		await page.evaluate(async () => (await import("/src/i18n/runtime.ts")).setLanguagePreference("en"));
		await page.getByRole("button", { name: "Choose model", exact: true }).waitFor();
		assert.equal(await page.locator(".composer-input").inputValue(), "保留输入 / keep draft");
		assert.equal(await page.evaluate(() => localStorage.getItem("skiff.workspace.v1")), catalogue);
		const diagnostic = await page.evaluate(async () => {
			try { await window.__TAURI_INTERNALS__.invoke("validate_project_directory", { path: "relative-invalid" }); }
			catch (error) { return { error, rendered: (await import("/src/i18n/message.ts")).renderMessage(error) }; }
		});
		assert.match(diagnostic.error.code, /^native:/);
		assert.doesNotMatch(diagnostic.rendered, /[\u3400-\u9fff]|native:/);
		assert.equal(requests.length, requestCount, "Language switching must not call the model");
		await page.screenshot({ path: join(artifacts, "cdp-i18n-en.png") });
		await page.evaluate(async () => (await import("/src/i18n/runtime.ts")).setLanguagePreference("zh-CN"));
		await page.fill(".composer-input", "");
		console.log("双语原生验证通过：真实回复与草稿保留、工作区未改变、未新增模型调用、结构化原生错误可显示英文。");
	}

	if (statisticsOnly) {
		await verifySessionStatistics(page, root, artifacts);
		assert.deepEqual(pageErrors, [], "No uncaught errors during statistics verification");
	} else {
	if (!modelPickerOnly) {
		// Performance receipts must survive a full WebView reload and pi history restore.
		await page.waitForFunction(() => {
			const workspace = JSON.parse(localStorage.getItem("skiff.workspace.v1"));
			return workspace.chats.find((chat) => chat.id === workspace.activeId)?.turnPerformances?.some((receipt) => receipt?.decodeMs > 0);
		});
		await page.getByRole("button", { name: "航行台", exact: true }).click();
		const performanceReading = { speed: await page.locator(".voyage-weather-speed strong").textContent(), timing: await page.locator(".voyage-weather-speed p > span").first().textContent() };
		assert.notEqual(performanceReading.speed, "—");
		await page.reload({ waitUntil: "domcontentloaded" });
		await page.waitForSelector(".composer-input", { timeout: 60_000 });
		await page.getByRole("button", { name: "航行台", exact: true }).click();
		await page.waitForFunction((expected) => document.querySelector(".voyage-weather-speed strong")?.textContent === expected.speed && document.querySelector(".voyage-weather-speed p > span")?.textContent === expected.timing, performanceReading);
		console.log("性能记录验证通过：首字延迟与平均解码航速在 WebView 重载和真实 pi 历史恢复后保持一致。");

	}

	await verifyReadOnlyPrompt(page, requests, REPLY, artifacts);
	if (pageErrors.length) throw new Error(`页面出现未捕获异常：${pageErrors.join(" | ")}`);

	// Exercise the same native command as the model-test buttons, over real IPC.
	// HTTP 200 without a model reply must never pass or leave a successful record.
	for (const modelId of [MODEL_ID, "test-html", "test-empty", "test-error"]) {
		const result = await page.evaluate(async ({ baseUrl, modelId }) => {
			return window.__TAURI_INTERNALS__.invoke("test_provider_connection", {
				baseUrl, apiKey: "dummy-local-key", modelId, protocol: "openai", timeoutSeconds: 5,
				requestId: crypto.randomUUID(),
			});
		}, { baseUrl: `http://127.0.0.1:${mockPort}/v1`, modelId });
		if (result.ok !== (modelId === MODEL_ID) || result.status !== 200) throw new Error(`模型测试误判 ${modelId}: ${JSON.stringify(result)}`);
		console.log(`模型测试 ${modelId}: ${result.ok ? "成功（有真实文本）" : result.error}`);
	}

	const discovered = await page.evaluate(async (baseUrl) => window.__TAURI_INTERNALS__.invoke("discover_relay_models", { baseUrl, apiKey: "dummy-local-key", protocol: "openai" }), `http://127.0.0.1:${mockPort}/v1`);
	assert.deepEqual(discovered.find((model) => model.id === "provider-private-alias"), { id: "provider-private-alias", vision: true, tools: false, reasoning: false, contextWindow: 64000, maxTokens: 2048 });
	assert.deepEqual(discovered.find((model) => model.id === MODEL_ID), { id: MODEL_ID }, "Missing provider metadata stays unknown for frontend defaults");
	await verifyProviderModels(page, agentDir, requests, MODEL_ID, REPLY, artifacts, () => devLog.join("").match(/\[skiff\] rpc_start instance=/g)?.length ?? 0);
	if (!modelPickerOnly) {
		await verifyFileTreeRefresh(page, root, artifacts, MODEL_ID, REPLY);
		await verifyGitTree(page, root, artifacts);
		const commitRoot = await verifyGitCommit(page, root, artifacts);
		await verifyFileContextMenu(page, commitRoot, artifacts);
	}
	assert.deepEqual(pageErrors, [], "No uncaught errors after full-chain verification");
	console.log(`\n验证通过：\n- mock 收到 ${requests.length} 次请求，model=${requests[0].model}，messages=${requests[0].messageCount}\n- 回复已渲染到真实窗口 DOM\n- 页面无未捕获异常\n- 截图：${shotPath}`);
	}
	}
} catch (error) {
	if (page) await page.screenshot({ path: join(artifacts, "cdp-failure.png") }).catch(() => {});
	await writeArtifacts();
	console.error(`\n验证失败：${error.stack ?? error.message}`);
	console.error(`dev 日志尾部：\n${devLog.join("").slice(-2000)}`);
	process.exitCode = 1;
} finally {
	// 还原真实工作区索引：先写回快照，再重载让应用按自己的规则重新持久化，然后才杀进程。
	if (page && storageSnapshot) {
		const restored = await page.evaluate((snapshot) => {
			localStorage.clear();
			for (const [key, value] of Object.entries(snapshot)) localStorage.setItem(key, value);
			return Object.keys(localStorage).length;
		}, storageSnapshot).catch(() => 0);
		await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
		// Chromium 的 localStorage 落盘有延迟；立刻 taskkill /F 会让还原值丢在内存里。
		await sleep(8000);
		console.log(`\n已还原 localStorage（${restored} 个键），项目与聊天列表未被污染`);
	}
	if (browserOnly && page && !process.exitCode) {
		try { await verifyNativeBrowserShutdown(page, root); }
		catch (error) { console.error(error); process.exitCode = 1; }
	}
	if (browserOnly && page && process.exitCode) {
		// A failed assertion must still give the native ownership service a chance to reap Chrome.
		await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|close", { label: "main" })).catch(() => {});
		await sleep(8000);
	}
	if ((codexOnly || claudeOnly) && page) {
		// Let the native owner reap app-server processes before deleting their home/cwd.
		await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:window|close", { label: "main" })).catch(() => {});
		const deadline = Date.now() + 10000;
		while (dev.exitCode === null && dev.signalCode === null && Date.now() < deadline) await sleep(100);
	}
	if (browser) await browser.close().catch(() => {});
	await cleanup();
}
