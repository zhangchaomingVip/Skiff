import { installMockClaude } from "./mockClaude.mjs";
import { installMockCodex } from "./mockCodex.mjs";
// Test-only Tauri bridge. Never imported by the application entry point.
import { gitHistoryFixture } from "./gitHistoryFixture.mjs";
import { installMockBrowser } from "./mockBrowser.mjs";
import { installMockGeneration } from "./mockGeneration.mjs";
import { installMockVideoGeneration } from "./mockVideoGeneration.mjs";
import { installMockDesignAssets } from "./mockDesignAssets.mjs";
export function installMockPi(target, storage, fixture, sessionOverrides) {
	const designAssets = installMockDesignAssets(storage);
	const browser = installMockBrowser(target);
	const generation = installMockGeneration(target, storage, () => relays);
	const videos = installMockVideoGeneration(target, storage, () => relays);
	const ensureConnectionUnused = async (ids) => {
		const configs = await Promise.all([generation.invoke("get_image_generation_config"), videos.invoke("get_video_generation_config")]);
		if (configs.some((config) => config.services.some((service) => ids.includes(service.relayId)))) throw new Error("供应商仍被生成服务引用，请先解除引用");
	};
	const callbacks = new Map();
	const listeners = new Map();
	const processes = new Map();
	const saved = sessionOverrides ?? JSON.parse(storage?.getItem("skiff.test.sessions") ?? "{}");
	const commands = [];
	const harnessUpdates = { latest: { pi: "0.58.0", codex: "0.164.0", claude: "2.1.334" }, installed: {}, fail: false, failUpgrade: false };
	const testRequests = [];
	const pendingTests = [];
	let deferTests = false;
	let metadata; try { metadata = JSON.parse(storage?.getItem("skiff.test.metadata.v1") ?? "null"); } catch { /* corrupt cache */ }
	metadata ??= { version: 1, tests: [], usage: [], connections: {} };
	let testOrder = Date.now() * 1000;
	const tickets = new Map(); const latestTests = new Map(); const cancelledTests = new Set();
	let failBatch = false; let failOrder = false;
	let webSearchProvider = "tavily";
	// Credentials are per engine in the real backend; the mock mirrors that shape so
	// the preview list shows the same rows.
	const webSearchCredentials = new Map();
	const webSearchStatus = () => {
		const engines = ["tavily", "exa", "deepseek", "custom"].map((provider) => {
			const stored = webSearchCredentials.get(provider) ?? null;
			return { provider, configured: !!stored, keyHint: stored && provider !== "custom" ? "…6d93" : undefined, baseUrl: provider === "custom" ? stored ?? undefined : undefined };
		});
		const active = engines.find((engine) => engine.provider === webSearchProvider);
		return { agentDir: "D:\\mock\\pi", provider: webSearchProvider, configured: !!active?.configured, keyHint: active?.keyHint, baseUrl: active?.baseUrl, extensionInstalled: false, enabled: false, configuredProviders: engines.filter((engine) => engine.configured).map((engine) => engine.provider), engines };
	};
	const connection = (relay) => JSON.stringify([relay.baseUrl.replace(/\/+$/, ""), relay.apiKey, relay.protocol ?? "openai", relay.timeoutSeconds]);
	const persistMetadata = () => storage?.setItem("skiff.test.metadata.v1", JSON.stringify({ ...metadata, connections: Object.fromEntries(Object.entries(metadata.connections).map(([id, entry]) => [id, { version: entry.version }])) }));
	const syncMetadata = () => {
		for (const relay of relays) {
			// Test fixtures keep a non-secret connection signature only in memory.
			const old = metadata.connections[relay.id];
			if (!old || old.signature && old.signature !== connection(relay)) metadata.connections[relay.id] = { signature: connection(relay), version: crypto.randomUUID() };
			metadata.connections[relay.id].signature = connection(relay);
		}
		metadata.tests = metadata.tests.filter((test) => relays.some((relay) => relay.id === test.relayId && relay.models.some((model) => model.modelId === test.modelId)));
		for (const test of metadata.tests) test.configChanged = test.configVersion !== metadata.connections[test.relayId]?.version;
	};
	const recordTest = (ticket, relayId) => {
		syncMetadata(); const entry = metadata.connections[relayId];
		if (entry?.signature !== ticket.signature || latestTests.get(`${ticket.relay.id}\0${ticket.modelId}`) !== ticket.order || cancelledTests.has(ticket.requestId)) return;
		if (!relays.some((relay) => relay.id === relayId && relay.models.some((model) => model.modelId === ticket.modelId))) return;
		metadata.tests = metadata.tests.filter((item) => item.relayId !== relayId || item.modelId !== ticket.modelId);
		metadata.tests.push({ relayId, modelId: ticket.modelId, configVersion: entry.version, completedAt: ticket.completedAt, ok: ticket.result.ok, latencyMs: ticket.result.latencyMs, status: ticket.result.status, errorCategory: ticket.result.ok ? null : "HTTP 请求失败", configChanged: false }); persistMetadata();
	};
	let historyTargets = [];
	// Tests can simulate a native folder picker result instead of a cancel.
	let dialogPath = null;
	const histories = new Map();
	let sequence = 0;
	let failSend = false;
	let settleOnNextClearQueue = false;
	// pi's thinking levels, lowest first; the ladder a model can advertise.
	const THINKING_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"];
	const referencePrices = { models: [], stale: false, fail: false };
	const discovery = { models: undefined };
	const relays = [
		{ id: "r1", name: "官方直连", baseUrl: "https://api.deepseek.com/v1", apiKey: "sk-mock-0000abcd", timeoutSeconds: 60, enabled: true, billingAccountId: "wallet-a" },
		{ id: "r2", name: "硅基低价", baseUrl: "https://api.siliconflow.cn/v1", apiKey: "sk-mock-1111efgh", timeoutSeconds: 60, enabled: true, billingAccountId: "wallet-b" },
		{ id: "r3", name: "官方", baseUrl: "https://api.moonshot.cn/v1", apiKey: "sk-mock-2222ijkl", timeoutSeconds: 60, enabled: true, billingAccountId: "wallet-a" },
	];
	// Provider-owned models: capabilities, prices and limits live on the model itself.
	const model = (modelId, overrides = {}) => ({ modelId, alias: "", inputCost: 1, outputCost: 4, cacheReadCost: 1, cacheWriteCost: 1, currency: "CNY", maxTokens: 4096, contextWindow: 32000, enabled: true, streaming: true, tools: true, reasoning: false, vision: false, thinkingLevels: ["minimal", "low", "medium", "high"], ...overrides });
	const deepseekChat = (overrides = {}) => model("deepseek-chat", { inputCost: 0.3, outputCost: 1.2, cacheReadCost: 0.3, cacheWriteCost: 0.3, maxTokens: 8192, contextWindow: 128000, ...overrides });
	const deepseekFlash = (overrides = {}) => model("deepseek-flash", { ...overrides });
	relays[0].models = [
		deepseekFlash({ reasoning: true }),
		deepseekChat({ reasoning: true }),
		model("deepseek-reasoner", { inputCost: 5, outputCost: 20, cacheReadCost: 5, cacheWriteCost: 5, currency: "USD", maxTokens: 16384, contextWindow: 256000, reasoning: true, thinkingLevels: [...THINKING_LEVELS] }),
	];
	relays[1].models = [
		model("deepseek-ai/DeepSeek-V3", { inputCost: 0.14, outputCost: 0.28, cacheReadCost: 0.14, cacheWriteCost: 0.14, maxTokens: 8192, contextWindow: 128000 }),
		model("glm-5.2", { maxTokens: 8192, contextWindow: 128000 }),
		model("glm-5.1", { inputCost: 0.8, outputCost: 3, cacheReadCost: 0.8, cacheWriteCost: 0.8, maxTokens: 8192, contextWindow: 128000 }),
	];
	relays[2].models = [model("kimi-k2", { inputCost: 0.6, outputCost: 2.4, cacheReadCost: 0.6, cacheWriteCost: 0.6, maxTokens: 8192, contextWindow: 128000, reasoning: true })];
	if (fixture) {
		relays[1].models.splice(1, 0, deepseekChat({ inputCost: 0.14, outputCost: 0.28 }));
		if (fixture === "archive") relays[0].models.find((entry) => entry.modelId === "deepseek-chat").alias = "Skiff Long Model Alias For Layout Testing";
		delete relays[2].billingAccountId;
		if (fixture === "authorization") for (const entry of relays[1].models) if (entry.modelId === "deepseek-ai/DeepSeek-V3" || entry.modelId === "deepseek-chat") entry.reasoning = true;
		if (fixture === "empty") for (const relay of relays) relay.models = [];
		if (fixture === "single" || fixture === "multi") {
			const modelId = fixture === "single" ? "deepseek-flash" : "deepseek-chat";
			for (const relay of relays) relay.models = relay.models.filter((entry) => entry.modelId === modelId);
		}
		if (fixture === "unknown") { relays[0].models = []; relays[1].models = []; }
	}
	if (fixture === "settings-info") {
		relays[1].protocol = "anthropic";
		relays[1].timeoutSeconds = 123;
		relays[1].excludedModelIds = ["excluded/deepseek-flash"];
		relays[0].models = [deepseekChat()];
		relays[1].models = ["excluded/deepseek-flash", "first/deepseek-v4.1-flash", "second/deepseek-v4.1-flash", "manual-history"].map((modelId, index) => deepseekChat({ modelId, alias: index === 3 ? "历史手动模型" : "", inputCost: index, outputCost: index * 2, currency: index % 2 ? "USD" : "CNY" }));
		relays.push({ ...relays[0], id: "local", name: "本机服务", baseUrl: "http://localhost:11434/v1", apiKey: "", enabled: false, models: [] });
		relays.push({ ...relays[0], id: "custom", name: "自定义端点", baseUrl: "https://unknown.example.com/v1", enabled: false, models: [deepseekFlash()] });
	}
	if (fixture === "picker") {
		const sample = relays[0].models[0];
		relays[0].models.push(deepseekFlash({ modelId: "deepseek-v4-pro" }));
		relays[1].models.push(...["deepseek-v4-pro", "deepseek-flash", "deepseek-flash-1017"].map((modelId) => deepseekFlash({ modelId })));
		relays[2].models.push(...["kimi-k3", "kimi-k2.7-code"].map((modelId) => deepseekFlash({ modelId })));
		relays[1].models.push(...["glm-5.3", "glm-5.3-flash"].map((modelId) => deepseekFlash({ modelId })));
		relays[0].models.push(
			...["deepseek-v4-1-flash-1017-uncensored", "deepseek-v4.1-flash-uncensored"].map((modelId) => ({ ...sample, modelId, contextWindow: 1_000_000, vision: true, inputCost: 1.08, outputCost: 4.32 })),
			{ ...sample, modelId: "personal-model" },
			{ ...sample, modelId: "unlisted-model", inputCost: 0, outputCost: 0 },
			{ ...sample, modelId: "disabled-model", enabled: false },
		);
		relays.push({ ...relays[0], id: "disabled-provider", name: "停用提供商", enabled: false, models: [{ ...sample, modelId: "disabled-provider-model" }] });
		relays[2].billingAccountId = "未标注";
	}
	const relayOf = (relayId) => relays.find((relay) => relay.id === relayId);
	// Same ladder pi uses: a level exists only when thinkingLevelMap declares it.
	const thinkingMap = (levels) => Object.fromEntries(THINKING_LEVELS.map((level) => [level, levels?.includes(level) ? level : null]));
	const thinkingLevelsOf = (entry) => entry.reasoning ? ["off", ...THINKING_LEVELS.filter((level) => entry.thinkingLevels.includes(level))] : ["off"];
	const offers = () => relays.filter((relay) => relay.enabled).flatMap((relay) => relay.models.filter((entry) => entry.enabled).map((entry) => ({ ...entry, offerId: `${relay.id}/${entry.modelId}`, relayId: relay.id, relayName: relay.name, providerKey: `skiff-relay-${relay.id}`, billingAccountId: relay.billingAccountId, priceMultiplier: relay.priceMultiplier, inputCost: entry.inputCost * (relay.priceMultiplier ?? 1), outputCost: entry.outputCost * (relay.priceMultiplier ?? 1), cacheReadCost: entry.cacheReadCost * (relay.priceMultiplier ?? 1), cacheWriteCost: entry.cacheWriteCost * (relay.priceMultiplier ?? 1), thinkingLevels: thinkingLevelsOf(entry) })));
	const piModels = () => offers().map((offer) => ({ ...offer, provider: offer.providerKey, id: offer.modelId, name: offer.alias || offer.modelId, input: offer.vision ? ["text", "image"] : ["text"], cost: { input: offer.inputCost, output: offer.outputCost }, thinkingLevelMap: offer.reasoning ? thinkingMap(offer.thinkingLevels) : null }));
	const models = piModels();
	let usdCnyRate = 7.2;
	const providerConfig = () => ({ version: 7, relays: structuredClone(relays), usdCnyRate });
	const persist = () => storage?.setItem("skiff.test.sessions", JSON.stringify(saved));
	const emit = (instanceId, event) => {
		for (const listener of listeners.values()) {
			if (listener.event === `rpc://${instanceId}`) callbacks.get(listener.handler)?.({ payload: JSON.stringify(event) });
		}
	};
	const codex = installMockCodex(emit, storage);
	const claude = installMockClaude(emit, storage);
	codex.controls.catalogFailure = new URLSearchParams(target.location?.search ?? "").has("catalog-error");
	target.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: (_event, id) => {
		callbacks.delete(listeners.get(id)?.handler);
		listeners.delete(id);
	} };
	target.__TAURI_INTERNALS__ = {
		transformCallback(callback) { const id = ++sequence; callbacks.set(id, callback); return id; },
		unregisterCallback(id) { callbacks.delete(id); },
		async invoke(command, args) {
			if (command === "harness_status") { if (args.path?.includes("missing")) throw new Error("未找到 CLI，请检查程序路径"); return { path: args.path || `C:\\mock\\${args.engine}.exe`, version: harnessUpdates.installed[args.engine] ?? (args.engine === "claude" ? "2.1.332 (Claude Code)" : args.engine === "codex" ? "codex-cli 0.163.0 (preview)" : "pi 0.58.0 (preview)") }; }
			if (command === "harness_latest_version") { if (harnessUpdates.fail) throw new Error("更新检查失败"); return harnessUpdates.latest[args.engine]; }
			if (command === "harness_upgrade") { if (harnessUpdates.failUpgrade) throw new Error("升级服务不可用"); harnessUpdates.installed[args.engine] = harnessUpdates.latest[args.engine]; return; }
			if (claude.handles(command, args)) return claude.invoke(command, args);
			if (codex.handles(command, args)) return codex.invoke(command, args);
			if (command === "read_system_prompt") return { content: "", sections: [
				{ name: "preamble", text: "你是 Skiff 桌面助手。这是测试预览的指令快照。" },
				{ name: "rules", text: "先阅读相关文件，再进行修改；完成后验证结果。" },
				{ name: "tools", text: "可使用文件读取、编辑和终端工具完成工作。" },
			] };
			if (command.includes("design_asset")) return designAssets.invoke(command, args);
			if (command.startsWith("browser_")) return browser.invoke(command, args);
			if (command.includes("image_generation")) return generation.invoke(command, args);
			if (command.includes("video_generation")) return videos.invoke(command, args);
			// Model discovery credentials must never enter the preview command log.
			commands.push({ command, args: command === "discover_relay_models" ? { baseUrl: args.baseUrl } : command === "test_settings_connection" ? { ...args, relay: { ...args.relay, apiKey: "[redacted]" } } : command === "test_provider_connection" || command === "probe_relay_endpoint" ? { ...args, apiKey: "[redacted]" } : args });
			if (command === "plugin:event|listen") { const id = ++sequence; listeners.set(id, args); return id; }
			if (command === "plugin:event|unlisten") return;
			if (command === "plugin:dialog|open") return dialogPath;
			if (command === "open_url") return;
			if (command === "set_history_workspace") { historyTargets = args.targets; return; }
			if (command === "read_session_statistics") {
				if (target.skiffStatisticsReadFailure) throw new Error("Cannot read local statistics");
				let skippedSessions = 0;
				const sessions = args.targets.flatMap(({ chatId, sessionFile }) => {
					const entries = histories.get(sessionFile) ?? saved[sessionFile];
					if (!entries || entries instanceof Error) { skippedSessions++; return []; }
					return [{ chatId, forked: false, requests: entries.filter(({ role }) => role === "assistant").map(({ id, provider, model, usage, stopReason, timestamp }, assistantIndex) => ({ id, provider, model, usage, stopReason, timestamp, assistantIndex })) }];
				});
				const images = await generation.invoke("list_image_generation_jobs");
				const videoJobs = await videos.invoke("list_video_generation_jobs");
				return { sessions, skippedSessions, images: images.filter(({ status }) => status === "completed"), videos: videoJobs.filter(({ status, remoteStatus }) => status === "completed" || remoteStatus === "completed"), skippedMedia: 0, codexTurns: (target.skiffCodexUsage ?? []).filter(row => (args.codexTargets ?? []).some(t => t.chatId === row.chatId && t.threadId === row.threadId)) };
			}
			if (command === "read_session_history") {
				if (!historyTargets.some((item) => item.chatId === args.chatId && item.sessionFile === args.sessionFile)) throw new Error("Not indexed");
				const messages = histories.get(args.sessionFile) ?? saved[args.sessionFile];
				if (!messages || messages instanceof Error) throw new Error("Unreadable history");
				const projection = messages.filter((message) => message.role === "user" || message.role === "assistant").map((message, index) => ({ entryId: message.entryId ?? `mock:${index}`, role: message.role, timestamp: message.timestamp, text: typeof message.content === "string" ? message.content : (message.content ?? []).filter((block) => block.type === "text").map((block) => block.text).join("\n\n") }));
				const version = JSON.stringify(projection);
				return { version, unchanged: args.knownVersion === version, messages: args.knownVersion === version ? [] : projection };
			}
			if (command === "delete_session_file") {
				// Mirrors the shell: deleting an already absent transcript is a no-op.
				const file = args.sessionFile;
				histories.delete(file);
				delete saved[file];
				persist();
				return;
			}
			if (["get_project_git_history", "get_project_git_commit", "get_project_git_commit_diff", "update_project_from_remote"].includes(command)) return gitHistoryFixture(command, args);
			if (command === "get_workspace_directory") return { name: "Skiff", path: "D:\\workspace\\Skiff" };
			if (command === "list_project_directory") {
				const entries = args.path === "src" ? [
					{ name: "components", path: "src/components", kind: "directory" },
					{ name: "App.tsx", path: "src/App.tsx", kind: "file", size: 18420 },
					{ name: "tokens.css", path: "src/tokens.css", kind: "file", size: 8120 },
				] : args.path === "src/components" ? [
					{ name: "ProjectPreview.tsx", path: "src/components/ProjectPreview.tsx", kind: "file", size: 4200 },
				] : args.path ? [] : [
					{ name: "src", path: "src", kind: "directory" },
					{ name: "features", path: "features", kind: "directory" },
					{ name: "package.json", path: "package.json", kind: "file", size: 1240 },
					{ name: "README.md", path: "README.md", kind: "file", size: 6030 },
				];
				return { path: args.path, entries, truncated: false };
			}
			if (command === "reveal_project_file") return;
			if (command === "read_project_file") return { path: args.path, kind: "text", content: args.path.endsWith(".json") ? "{\n\t\"name\": \"skiff-agent\"\n}\n" : "import { useState } from \"react\";\n\nexport function Preview() {\n\treturn <main>Skiff</main>;\n}\n", size: 112, modifiedMs: Date.now(), version: "mock-file-v1" };
			if (command === "get_project_git_status") return { repositoryRoot: "D:\\workspace\\Skiff", scope: "", branch: "codex/project-workbench", upstream: "origin/main", head: "87ad2410c75d", version: "mock-git-v1", entries: [
				{ path: "src/App.tsx", kind: "modified", indexStatus: " ", worktreeStatus: "M", selectable: true, rollbackable: true },
				{ path: "src/components/ProjectPreview.tsx", kind: "untracked", indexStatus: "?", worktreeStatus: "?", selectable: true, rollbackable: false },
			] };
			if (command === "get_project_git_diff") return { path: args.path, kind: "text", content: "diff --git a/src/App.tsx b/src/App.tsx\n--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -1,2 +1,3 @@\n import App from \"./App\";\n+import { ProjectPreview } from \"./components/ProjectPreview\";\n", truncated: false, version: "mock-git-v1" };
			if (command === "commit_project_files") {
				const events = [{ stage: "checking" }, { stage: "committed", commit: "a13fc921" }, ...(args.push ? [{ stage: "pushing", commit: "a13fc921" }] : [])];
				const channel = callbacks.get(args.onProgress?.id);
				events.forEach((message, index) => channel?.({ message, index }));
				channel?.({ end: true, index: events.length });
				return { repositoryRoot: "D:\\workspace\\Skiff", commit: "a13fc921", changedPaths: args.paths, version: "mock-git-v2", pushed: !!args.push };
			}
			if (command === "rollback_project_files") return { repositoryRoot: "D:\\workspace\\Skiff", changedPaths: args.paths, version: "mock-git-v2" };
			if (command === "set_usd_cny_rate") { usdCnyRate = args.rate; return providerConfig(); }
			if (command === "list_providers") {
				if (fixture === "loading") await new Promise(() => {});
				if (fixture === "error") throw new Error("预览：模型目录暂时不可用，请重试");
				return providerConfig();
			}
			if (command === "list_model_runtime") return offers();
			if (command === "fetch_public_catalog") {
				if (referencePrices.fail) throw new Error("参考价格查询失败");
				return { models: structuredClone(referencePrices.models), stale: referencePrices.stale, fetchedAt: 0 };
			}
			if (command === "list_settings_metadata") { syncMetadata(); return structuredClone({ version: 1, tests: metadata.tests, usage: metadata.usage }); }
			if (command === "preview_relay_batch" || command === "batch_relays") {
				if (!args.relayIds.length || new Set(args.relayIds).size !== args.relayIds.length || args.relayIds.some((id) => !relayOf(id))) throw new Error("所选供应商已不存在，请重新加载预览");
				const config = providerConfig(); const token = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(config))))).map((byte) => byte.toString(16).padStart(2, "0")).join("");
				const impact = { token, names: args.relayIds.map((id) => relayOf(id).name), modelCount: args.relayIds.reduce((count, id) => count + relayOf(id).models.length, 0) };
				if (command === "preview_relay_batch") return impact;
				if (failBatch) { failBatch = false; throw new Error("模拟保存失败，整批未提交"); }
				if (token !== args.expectedToken) throw new Error("配置已变化，操作未提交，请重新确认影响预览");
				if (args.operation === "delete") { await ensureConnectionUnused(args.relayIds); for (let i = relays.length - 1; i >= 0; i--) if (args.relayIds.includes(relays[i].id)) relays.splice(i, 1); }
				else { for (const relay of relays) if (args.relayIds.includes(relay.id)) relay.enabled = args.operation === "enable"; }
				return providerConfig();
			}
			if (command === "cancel_provider_test") { cancelledTests.add(args.requestId); return; }
			if (command === "test_settings_connection") {
				syncMetadata(); const ticket = { ...args, order: ++testOrder, signature: connection(args.relay) };
				latestTests.set(`${args.relay.id}\0${args.modelId}`, ticket.order);
				const result = await target.__TAURI_INTERNALS__.invoke("test_provider_connection", { ...args.relay, modelId: args.modelId, requestId: args.requestId });
				ticket.result = result; ticket.completedAt = Date.now();
				if (!cancelledTests.has(args.requestId)) { if (args.draft) tickets.set(args.requestId, ticket); else recordTest(ticket, args.relay.id); }
				return result;
			}
			if (command === "test_provider_connection") {
				const { apiKey: _key, ...request } = args;
				testRequests.push(request);
				if (deferTests) return new Promise((resolve, reject) => pendingTests.push({ requestId: args.requestId, resolve, reject }));
				if (String(args.baseUrl).includes("fail")) return { ok: false, latencyMs: 42, status: 401, error: "Invalid API key" };
				return { ok: true, latencyMs: 137, status: 200, error: null };
			}


			if (command === "save_relay") {
				const incoming = args.relay;
				if (!incoming.name?.trim() || incoming.name.trim().length > 32) throw new Error("显示名需为 1–32 个字符");
				if (!/^https?:\/\//.test(incoming.baseUrl ?? "")) throw new Error("Base URL 必须以 http:// 或 https:// 开头");
				if (relays.some((relay) => relay.id !== incoming.id && relay.name === incoming.name.trim())) throw new Error("中转名称不能重复");
				if (!incoming.id) {
					if (!incoming.apiKey?.trim()) throw new Error("新中转需要 API Key");
					incoming.id = `r${relays.length + 1}`;
				} else if (!incoming.apiKey) {
					incoming.apiKey = relayOf(incoming.id)?.apiKey ?? "";
				}
				incoming.timeoutSeconds = Math.min(600, Math.max(5, incoming.timeoutSeconds ?? 60));
				const index = relays.findIndex((relay) => relay.id === incoming.id);
				if (index < 0) relays.push(incoming); else relays[index] = incoming;
				for (const id of args.testRequestIds ?? []) { const ticket = tickets.get(id); if (ticket) { recordTest(ticket, incoming.id); tickets.delete(id); } }
				return providerConfig();
			}
			if (command === "delete_relay") {
				await ensureConnectionUnused([args.relayId]);
				const index = relays.findIndex((relay) => relay.id === args.relayId);
				if (index < 0) throw new Error("找不到要删除的中转");
				relays.splice(index, 1);
				return providerConfig();
			}
			if (command === "set_relay_enabled") {
				const relay = relayOf(args.relayId);
				if (!relay) throw new Error("找不到该中转");
				relay.enabled = !!args.enabled;
				return providerConfig();
			}



			if (command === "probe_relay_endpoint") {
				await new Promise((resolve) => target.setTimeout(resolve, 350));
				if (args.apiKey === "invalid" || String(args.baseUrl).includes("fail")) return { ok: false, latencyMs: 25, status: 401, error: "密钥无效" };
				if (String(args.baseUrl).includes("timeout")) return { ok: false, latencyMs: 10000, status: null, error: "连接超时" };
				if (String(args.baseUrl).includes("missing")) return { ok: false, latencyMs: 25, status: 404, error: "端点不支持模型列表接口" };
				return { ok: true, latencyMs: 132, status: 200, error: null };
			}
			if (command === "discover_relay_models") {
				await new Promise((resolve) => target.setTimeout(resolve, 350));
				if (args.apiKey === "invalid") throw new Error("密钥无效或未授权");
				if (String(args.baseUrl).includes("missing")) throw new Error("该地址不支持 /models 接口，请手动填写");
				if (discovery.models) return structuredClone(discovery.models);
				const ids = ["deepseek-chat", "deepseek-flash", "deepseek-reasoner", "Kimi-K2", "moonshot-v1", "glm-4.6", "chatglm-6b", "glm-5.4", "glm-5.4-flash", ...Array.from({ length: 22 }, (_, i) => `a-model-${String(i).padStart(2, "0")}`)];
				return ids.map((id) => ({ id, reasoning: false, vision: false, tools: false }));
			}
			if (command === "validate_project_directory") {
				if (!/^D:\\workspace\\[\w-]+$/.test(args.path)) throw new Error("请输入存在的文件夹的绝对路径");
				return { name: args.path.split("\\").at(-1), path: args.path };
			}
			if (command === "rpc_start") {
				const file = `mock-session-${crypto.randomUUID()}.jsonl`;
				processes.set(args.options.instanceId, { file, queue: { steering: [], followUp: [] }, messages: [], model: models[0], thinkingLevel: "high", isStreaming: false });
				return;
			}
			if (command === "rpc_stop") { target.clearTimeout(processes.get(args.instanceId)?.timer); processes.delete(args.instanceId); return; }
			if (command === "get_web_search_status") return webSearchStatus();
			if (command === "validate_web_search") {
				const provider = args?.provider ?? webSearchProvider;
				const ok = webSearchCredentials.has(provider);
				return { provider, ok, message: ok ? "验证通过" : "尚未配置" };
			}
			if (command === "set_web_search_provider") { webSearchProvider = args.provider; return; }
			if (command === "save_web_search_key") {
				webSearchCredentials.set(args.provider, args.provider === "custom" ? args.baseUrl : args.apiKey);
				webSearchProvider = args.provider;
				return;
			}
			if (command === "clear_web_search_key") { webSearchCredentials.delete(args?.provider ?? webSearchProvider); return; }
			if (command === "install_web_search_extension") return false;
			if (command === "generate_chat_title") {
				const relay = relays.find((item) => item.id === args.relayId && item.enabled !== false);
				if (!relay) throw new Error("标题模型所属的供应商不存在或已停用");
				const model = relay.models?.find((item) => item.modelId === args.modelId && item.enabled !== false);
				if (!model) throw new Error("标题模型不可用");
				if (!String(args.prompt ?? "").includes("生成一个简短的会话标题")) throw new Error("标题请求缺少指令");
				return "示例对话标题";
			}
			if (command !== "rpc_send") throw new Error(`Unknown mock command: ${command}`);
			if (failSend) { failSend = false; throw new Error("Simulated transport failure"); }
			const request = JSON.parse(args.message);
			const session = processes.get(args.instanceId);
			if (!session) throw new Error("No active process");
			const respond = (data, success = true) => emit(args.instanceId, { type: "response", id: request.id, success, data, error: success ? undefined : data });
			switch (request.type) {
				case "get_entries": {
					const entries = session.messages.map((message, index) => {
						message.entryId ??= crypto.randomUUID();
						return { id: message.entryId, parentId: index ? session.messages[index - 1].entryId : null, type: "message", message };
					});
					respond({ entries, leafId: entries.at(-1)?.id ?? null }); break;
				}
				case "get_commands": respond({ commands: [{ name: "review", source: "extension", description: "检查当前项目的代码" }, { name: "plan", source: "prompt", description: "制定实现计划" }] }); break;
				case "get_fork_messages": respond({ messages: session.messages.filter((message) => message.role === "user").map((message) => { message.entryId ??= crypto.randomUUID(); return { entryId: message.entryId, text: message.content }; }) }); break;
				case "fork": {
					if (request.entryId === "cancelled") { respond({ cancelled: true }); break; }
					const index = session.messages.findIndex((message) => message.entryId === request.entryId);
					if (index < 0) { respond("Unknown entry", false); break; }
					const text = session.messages[index].content;
					session.messages = structuredClone(session.messages.slice(0, index));
					session.file = `mock-session-${crypto.randomUUID()}.jsonl`;
					saved[session.file] = session.messages; persist();
					respond({ text, cancelled: false }); break;
				}
				case "never_reply": break;
				case "get_state": respond({ model: session.model, thinkingLevel: session.thinkingLevel, sessionFile: session.file, isStreaming: session.isStreaming, isCompacting: false, steeringMode: "all", followUpMode: "one-at-a-time", pendingMessageCount: session.queue.steering.length + session.queue.followUp.length }); break;
				case "get_session_stats": {
					const latest = [...session.messages].reverse().find((message) => message.role === "assistant" && message.usage);
					const usage = latest?.usage;
					respond({ contextUsage: { tokens: usage ? usage.input + usage.cacheRead + usage.cacheWrite + usage.output : null, contextWindow: session.model.contextWindow ?? 128000, percent: usage ? (usage.input + usage.cacheRead + usage.cacheWrite + usage.output) / (session.model.contextWindow ?? 128000) * 100 : null } });
					break;
				}
				case "get_available_thinking_levels": respond({ levels: session.model.thinkingLevels ?? (session.model.reasoning ? ["off", "minimal", "low", "medium", "high"] : ["off"]) }); break;
				// Like pi, an unsupported level is clamped rather than rejected.
				case "set_thinking_level": { const levels = session.model.thinkingLevels ?? (session.model.reasoning ? ["off", "minimal", "low", "medium", "high"] : ["off"]); session.thinkingLevel = levels.includes(request.level) ? request.level : levels.filter((level) => level !== "off").at(-1) ?? "off"; respond({}); break; }
				case "get_available_models": respond({ models: piModels() }); break;
				case "get_messages": respond({ messages: session.messages }); break;
				case "switch_session": {
					if (request.sessionPath === "cancelled.jsonl") { respond({ cancelled: true }); break; }
					if (!saved[request.sessionPath]) { respond("Session file missing", false); break; }
					session.file = request.sessionPath;
					session.messages = structuredClone(saved[session.file]);
					respond({ cancelled: false });
					break;
				}
				case "set_model": session.model = piModels().find((m) => m.id === request.modelId && m.provider === request.provider) ?? { provider: request.provider, id: request.modelId, name: request.modelId }; if (!session.model.reasoning) session.thinkingLevel = "off"; respond(session.model); break;
				case "extension_ui_response": break;
				case "clear_queue": {
					const removed = session.queue;
					session.queue = { steering: [], followUp: [] };
					emit(args.instanceId, { type: "queue_update", ...session.queue });
					if (settleOnNextClearQueue) {
						settleOnNextClearQueue = false;
						target.clearTimeout(session.timer);
						session.isStreaming = false;
						emit(args.instanceId, { type: "agent_end" });
						emit(args.instanceId, { type: "agent_settled" });
					}
					respond(removed);
					break;
				}
				case "steer":
				case "follow_up": {
					if (String(request.message).startsWith("/review")) { respond("Extension command cannot be queued", false); break; }
					session.queue[request.type === "steer" ? "steering" : "followUp"].push(request.message);
					emit(args.instanceId, { type: "queue_update", ...session.queue }); respond({ disposition: "queued" }); break;
				}
				case "prompt": {
					if (String(request.message).startsWith("/review")) { emit(args.instanceId, { type: "extension_ui_request", id: crypto.randomUUID(), method: "notify", message: "Review handled" }); respond({ disposition: "handled" }); break; }
					if (session.isStreaming && request.streamingBehavior) {
						const field = request.streamingBehavior === "steer" ? "steering" : "followUp";
						session.queue[field].push(request.message);
						emit(args.instanceId, { type: "queue_update", ...session.queue });
						respond({ disposition: "queued" });
						break;
					}
					const user = { role: "user", content: request.images?.length ? [...(request.message ? [{ type: "text", text: request.message }] : []), ...request.images] : request.message };
					session.messages.push(user);
					saved[session.file] = session.messages;
					persist();
					if (String(request.message ?? "").includes("触发失败") || String(request.message ?? "").includes("触发跨账户")) {
						session.isStreaming = false;
						emit(args.instanceId, { type: "agent_start" });
						emit(args.instanceId, { type: "error", errorMessage: String(request.message).includes("触发跨账户") ? "503 Service Unavailable：提供商暂时不可用" : "401 Unauthorized：提供商拒绝了这次请求" });
						emit(args.instanceId, { type: "agent_end" }); emit(args.instanceId, { type: "agent_settled" });
						respond({ disposition: "started" });
						break;
					}
					session.isStreaming = true;
					emit(args.instanceId, { type: "agent_start" });
					emit(args.instanceId, { type: "message_start", message: user });
					emit(args.instanceId, { type: "message_end", message: user });
					emit(args.instanceId, { type: "message_start", message: { role: "assistant", provider: session.model.provider, model: session.model.id } });
					emit(args.instanceId, { type: "message_update", assistantMessageEvent: { type: "text_start", contentIndex: 0 } });
					respond({ disposition: "started" });
					if (fixture === "voyage-fishing") break;
					if (fixture === "voyage-tool") {
						emit(args.instanceId, { type: "message_end", message: { role: "assistant", content: [{ type: "toolCall", id: "voyage-call", name: "read", arguments: { path: "README.md" } }] } });
						break;
					}
					const thinking = fixture === "voyage-thinking";
					if (thinking) emit(args.instanceId, { type: "message_update", assistantMessageEvent: { type: "thinking_start", contentIndex: 0 } });
					const text = "我会先梳理项目结构，再检查核心模块之间的关系。\n\n项目采用 **React + TypeScript** 构建界面，通过 Tauri 与本地 pi 会话连接。\n\n接下来可以从 `src/chat/` 的会话管理入手。";
					let offset = 0;
					const stream = () => {
						if (!processes.has(args.instanceId) || !session.isStreaming) return;
						emit(args.instanceId, { type: "message_update", assistantMessageEvent: { type: thinking ? "thinking_delta" : "text_delta", contentIndex: 0, delta: text.slice(offset, offset + 8) } });
						offset += 8;
						if (offset < text.length) { session.timer = target.setTimeout(stream, fixture?.startsWith("voyage-") ? 250 : 80); return; }
						const assistant = { role: "assistant", timestamp: Date.now(), provider: session.model.provider, model: session.model.id, content: [{ type: "text", text }], usage: { input: 77984, cacheRead: 715968, cacheWrite: 0, output: 12249, reasoning: 8035, totalTokens: 806201 } };
						const offer = offers().find((offer) => offer.providerKey === assistant.provider && offer.modelId === assistant.model);
						if (offer) { metadata.usage = metadata.usage.filter((item) => item.relayId !== offer.relayId); metadata.usage.push({ relayId: offer.relayId, usedAt: Date.now() }); persistMetadata(); for (const listener of listeners.values()) if (listener.event === "settings-metadata-changed") callbacks.get(listener.handler)?.({ payload: null }); }
						emit(args.instanceId, { type: "message_end", message: assistant });
						session.messages.push(assistant);
						persist();
						session.isStreaming = false;
						emit(args.instanceId, { type: "agent_end" }); emit(args.instanceId, { type: "agent_settled" });
					};
					session.timer = target.setTimeout(stream, 100);
					break;
				}
				case "abort": target.clearTimeout(session.timer); session.isStreaming = false; emit(args.instanceId, { type: "agent_end" }); emit(args.instanceId, { type: "agent_settled" }); respond({}); break;
				default: respond("Unsupported command", false);
			}
		},
	};
	return { harnessUpdates, codex, designAssets, browser, generation, videos, relays, metadata, referencePrices, discovery, failNextOrder: () => { failOrder = true; }, failNextBatch: () => { failBatch = true; }, histories, saved, commands, processes, listeners, callbacks, emit, testRequests, pendingTests, deferTests: (value) => { deferTests = value; }, failNextSend: () => { failSend = true; }, settleOnNextClearQueue: () => { settleOnNextClearQueue = true; }, setDialogPath: (value) => { dialogPath = value; } };
}
