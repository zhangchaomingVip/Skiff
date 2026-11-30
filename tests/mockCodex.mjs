// Test-only app-server protocol; no CLI or model calls.
export function installMockCodex(emit, storage) {
	const processes = new Map(), threads = new Map(JSON.parse(storage?.getItem("skiff.test.codex.threads") ?? "[]"));
	const requests = [], controls = { catalogFailure: false, accountMode: "chatgpt", windowsSandbox: "ready", denyFullAccess: false, permissionFailure: false, permissionMismatch: false, permissionDelay: 0, permissionReviewer: "user" };
	const inheritedPermissions = { approvalPolicy: "on-request", approvalsReviewer: "user", sandbox: { type: "workspaceWrite", writableRoots: [], networkAccess: false } };
	const permissionFields = params => params.permissions === ":danger-full-access" ? { approvalPolicy: "never", approvalsReviewer: "user", sandbox: { type: "dangerFullAccess" } } : params.permissions === ":workspace" ? { approvalPolicy: "on-request", approvalsReviewer: controls.permissionReviewer, sandbox: { type: "workspaceWrite", writableRoots: [], networkAccess: false } } : {};
	const persist = () => storage?.setItem("skiff.test.codex.threads", JSON.stringify([...threads]));
	const models = ["gpt-5.4", "gpt-5.4-mini", "deepseek-chat"].map(model => ({ id: `catalog-${model}`, model, displayName: model, supportedReasoningEfforts: ["low", "medium", "high"].map(reasoningEffort => ({ reasoningEffort })), defaultReasoningEffort: "medium" }));
	return {
		requests, controls, processes,
		handles: (command, args) => command.startsWith("codex_") || ((command === "rpc_send" || command === "rpc_stop") && processes.has(args.instanceId)),
		async invoke(command, args) {
			if (command === "codex_status") return "codex-cli 0.163.0 (preview)";
			if (command === "codex_start") { processes.set(args.instanceId, {}); return; }
			const process = processes.get(args.instanceId);
			if (command === "rpc_stop") { clearTimeout(process.timer); clearTimeout(process.permissionTimer); processes.delete(args.instanceId); return; }
			const request = JSON.parse(args.message);
			requests.push(request);
			const reply = result => emit(args.instanceId, { id: request.id, result });
			const event = (method, params) => emit(args.instanceId, { method, params: { threadId: process.thread?.id, ...params } });
			if (request.result) { event("serverRequest/resolved", { requestId: request.id }); process.finish?.(); return; }
			switch (request.method) {
				case "initialize": reply({ userAgent: "mock-codex" }); break;
				case "initialized": break;
				case "account/read": reply({ account: controls.accountMode === "chatgpt" ? { type: "chatgpt" } : null, requiresOpenaiAuth: controls.accountMode !== "custom" }); break;
				case "config/read": reply({ config: { model: "gpt-5.4", model_provider: "openai", model_reasoning_effort: "medium" } }); break;
				case "configRequirements/read": reply({ requirements: controls.denyFullAccess ? { allowedSandboxModes: ["read-only", "workspace-write"] } : null }); break;
				case "permissionProfile/list": reply({ data: [{ id: ":workspace", allowed: true }, { id: ":danger-full-access", allowed: !controls.denyFullAccess }] }); break;
				case "windowsSandbox/readiness": reply({ status: controls.windowsSandbox }); break;
				case "thread/settings/update": {
					if (controls.permissionFailure || (controls.denyFullAccess && request.params.permissions === ":danger-full-access")) { emit(args.instanceId, { id: request.id, error: { code: -32600, message: "管理策略拒绝权限切换" } }); break; }
					const update = () => {
						if (!processes.has(args.instanceId)) return;
						if (!controls.permissionMismatch) Object.assign(process.thread, permissionFields(request.params));
						persist(); reply({}); event("thread/settings/updated", { threadSettings: { ...process.thread, sandboxPolicy: process.thread.sandbox } });
					};
					if (controls.permissionDelay) process.permissionTimer = setTimeout(update, controls.permissionDelay); else update();
					break;
				}
				case "model/list": if (controls.catalogFailure) emit(args.instanceId, { id: request.id, error: { code: -32603, message: "预览模型目录暂不可用" } }); else reply({ data: request.params.cursor ? models.slice(1) : models.slice(0, 1), nextCursor: request.params.cursor ? null : "page-2" }); break;
				case "thread/start": { const thread = { id: crypto.randomUUID(), turns: [], model: "gpt-5.4", effort: "medium", ...inheritedPermissions, ...permissionFields(request.params) }; threads.set(thread.id, thread); persist(); process.thread = thread; reply({ thread, model: thread.model, modelProvider: "openai", reasoningEffort: thread.effort, approvalPolicy: thread.approvalPolicy, approvalsReviewer: thread.approvalsReviewer, sandbox: thread.sandbox }); break; }
				case "thread/resume": case "thread/read": { const thread = threads.get(request.params.threadId); if (thread) Object.assign(thread, { ...inheritedPermissions, ...thread, ...(request.method === "thread/resume" ? permissionFields(request.params) : {}) }); process.thread = thread; reply({ thread, model: thread?.model ?? "gpt-5.4", modelProvider: "openai", reasoningEffort: thread?.effort ?? "medium", approvalPolicy: thread?.approvalPolicy ?? inheritedPermissions.approvalPolicy, approvalsReviewer: thread?.approvalsReviewer ?? inheritedPermissions.approvalsReviewer, sandbox: thread?.sandbox ?? inheritedPermissions.sandbox }); break; }
				case "turn/start": {
					process.thread.model = request.params.model ?? process.thread.model; process.thread.effort = request.params.effort ?? process.thread.effort;
					const turn = { id: crypto.randomUUID(), status: "inProgress", items: [], itemsView: "full" }; process.turn = turn; process.thread.turns.push(turn);
					reply({ turn }); event("turn/started", { turn });
					const user = { id: crypto.randomUUID(), type: "userMessage", content: request.params.input }; turn.items.push(user); event("item/completed", { turnId: turn.id, item: user });
					process.finish = () => {
						if (!processes.has(args.instanceId)) return;
						const item = { id: crypto.randomUUID(), type: "agentMessage", text: "Codex 预览回复：已收到任务。" }; turn.items.push(item);
						event("item/started", { turnId: turn.id, item: { ...item, text: "" } }); event("item/agentMessage/delta", { turnId: turn.id, itemId: item.id, delta: item.text }); event("item/completed", { turnId: turn.id, item });
						turn.status = "completed"; persist(); event("turn/completed", { turn });
					};
					const text = JSON.stringify(request.params.input);
					if (text.includes("APPROVAL")) emit(args.instanceId, { id: "approval-preview", method: "item/commandExecution/requestApproval", params: { threadId: process.thread.id, turnId: turn.id, command: "Write-Output preview", availableDecisions: ["accept", "decline", "cancel"] } });
					else if (text.includes("QUESTION")) emit(args.instanceId, { id: 8, method: "item/tool/requestUserInput", params: { threadId: process.thread.id, turnId: turn.id, questions: [{ id: "style", question: "选择输出格式", options: [{ label: "表格" }, { label: "文字" }] }, { id: "note", question: "补充要求", options: [] }] } });
					else if (!text.includes("WAIT")) process.timer = setTimeout(process.finish, 80);
					break;
				}
				case "turn/steer": {
					const text = JSON.stringify(request.params.input);
					if (text.includes("INTERNAL_ERROR")) { emit(args.instanceId, { id: request.id, error: { code: -32603, message: "mock internal steer error" } }); process.timer = setTimeout(process.finish, 80); break; }
					if (text.includes("RACE_END")) process.finish();
					if (process.turn?.status !== "inProgress" || process.turn.id !== request.params.expectedTurnId) { emit(args.instanceId, { id: request.id, error: { code: -32600, message: "no active turn to steer" } }); break; }
					const user = { id: crypto.randomUUID(), type: "userMessage", content: request.params.input };
					process.turn.items.push(user); reply({ turnId: process.turn.id });
					event("item/completed", { turnId: process.turn.id, item: user });
					if (!text.includes("KEEP_RUNNING")) process.timer = setTimeout(process.finish, 80);
					break;
				}
				case "turn/interrupt": clearTimeout(process.timer); process.turn.status = "interrupted"; reply({}); event("turn/completed", { turn: process.turn }); break;
				default: emit(args.instanceId, { id: request.id, error: { code: -32601, message: "Unsupported mock method" } });
			}
		},
	};
}
