import { message as productMessage } from "../i18n/message";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CodexRpc, CodexRpcError, type CodexEvent } from "../rpc/CodexRpc";
import { codexInput } from "./codexInput";
import { applyCodexModelEvent, codexModel, codexSelectionState, readCodexCatalog, selectCodexEffort, selectCodexModel } from "./codexModels";
import { hydrateCodexTurns } from "./codexHistory";
import { codexDialog, codexHistory, codexReduce, codexReply, record } from "./codexState";
import type { EngineSession } from "./engine";
import type { PiSessionActions, SessionOwner, SessionTarget } from "./usePiSession";
import { initialSessionState, type SessionState } from "./types";
import { applyCodexPermissionMode, codexPermissionParams, permissionBlockReason, permissionError, permissionMatches, readEffectivePermissions, readPermissionSupport, type CodexPermissionMode } from "./codexPermissions";

let generation = 0;
interface Snapshot { owner: SessionOwner; phase: "loading" | "ready" | "error"; state: SessionState; threadId?: string; touched?: boolean; pending?: boolean; elapsedMs: number }
export function useCodexSession(target: SessionTarget): EngineSession {
	const [revision, setRevision] = useState(0);
	const owner = useMemo(() => ({ id: target.id, cwd: target.cwd, generation: ++generation }), [target.id, target.cwd, revision]);
	const ownerRef = useRef<SessionOwner>(); ownerRef.current = owner;
	const targetRef = useRef(target); targetRef.current = target;
	const empty = useMemo<Snapshot>(() => ({ owner, phase: "loading", state: { ...initialSessionState, engine: "codex", codexSelection: targetRef.current.codexSelection, codexPermissions: { mode: targetRef.current.codexPermissionMode, fullAccessConfirmed: targetRef.current.codexFullAccessConfirmed, changing: true } }, elapsedMs: targetRef.current.elapsedMs ?? 0 }), [owner]);
	const [saved, setSaved] = useState(empty);
	const snapshot = saved.owner === owner ? saved : empty;
	const snapshotRef = useRef(snapshot); snapshotRef.current = snapshot;
	const rpcRef = useRef<CodexRpc>();
	const previousStop = useRef<Promise<void>>(Promise.resolve());
	const submitting = useRef<Promise<unknown>>();
	const submittedModel = useRef<SessionState["model"]>();
	const catalogRequest = useRef<Promise<void>>();
	const requests = useRef(new Map<string, CodexEvent>());
	const replies = useRef(new Set<string>());
	const current = useCallback(() => ownerRef.current === owner, [owner]);
	const update = useCallback((fn: (value: Snapshot) => Snapshot) => {
		if (!current()) return;
		const next = fn(snapshotRef.current.owner === owner ? snapshotRef.current : empty);
		snapshotRef.current = next; setSaved(next);
	}, [current, owner, empty]);
	const fail = useCallback((error: unknown) => update(s => ({ ...s, phase: "error", state: { ...s.state, lastError: error instanceof Error ? error.message : String(error) } })), [update]);
	const refreshPermissions = useCallback(async () => {
		if (!current() || !rpcRef.current || snapshotRef.current.phase !== "ready" || snapshotRef.current.state.codexPermissions?.changing) return;
		const support = await readPermissionSupport(rpcRef.current, /Win/i.test(navigator.platform));
		update(s => ({ ...s, state: { ...s.state, codexPermissions: { ...s.state.codexPermissions, support } } }));
	}, [current, update]);
	const setPermissionMode = useCallback(async (mode: CodexPermissionMode) => {
		const rpc = rpcRef.current, snapshot = snapshotRef.current;
		if (!current() || !rpc || snapshot.phase !== "ready" || !snapshot.threadId || snapshot.pending || submitting.current || snapshot.state.isStreaming || snapshot.state.activeRun || snapshot.state.stopping || snapshot.state.dialogs?.length || snapshot.state.codexPermissions?.changing) return false;
		const previous = snapshot.state.codexPermissions;
		if (previous?.support?.disallowed[mode]) return false;
		update(s => ({ ...s, pending: true, state: { ...s.state, codexPermissions: { ...s.state.codexPermissions, changing: true, error: undefined } } }));
		try {
			const effective = permissionMatches(previous?.effective, mode, targetRef.current.cwd) && !previous?.uncertain ? previous?.effective! : await applyCodexPermissionMode(rpc, snapshot.threadId, mode);
			if (!current()) return false;
			if (!permissionMatches(effective, mode, targetRef.current.cwd)) throw new Error(productMessage("runtimeContent:codexReportedPermissionsThatDoNotMatchThe"));
			const support = await readPermissionSupport(rpc, /Win/i.test(navigator.platform));
			if (!current()) return false;
			update(s => ({ ...s, state: { ...s.state, codexPermissions: { mode, effective, support, fullAccessConfirmed: previous?.fullAccessConfirmed || mode === "full" } } }));
			return true;
		} catch (error) {
			update(s => ({ ...s, state: { ...s.state, codexPermissions: { ...s.state.codexPermissions, changing: false, uncertain: !(error instanceof CodexRpcError) || previous?.uncertain || JSON.stringify(s.state.codexPermissions?.effective) !== JSON.stringify(previous?.effective), error: permissionError(error) } } }));
			return false;
		} finally { update(s => ({ ...s, pending: false, state: { ...s.state, codexPermissions: { ...s.state.codexPermissions, changing: false } } })); }
	}, [current, update]);
	const refreshModels = useCallback(async () => {
		if (!current() || !rpcRef.current || snapshotRef.current.phase !== "ready") return;
		if (catalogRequest.current) return catalogRequest.current;
		const request = (async () => {
			try {
				const models = await readCodexCatalog(rpcRef.current!, snapshotRef.current.state.runtimeModel);
				update(s => ({ ...s, state: { ...codexSelectionState(s.state, models, s.state.runtimeModel!, s.state.codexSelection, s.state.model?.id === s.state.runtimeModel?.id ? s.state.thinkingLevel : undefined), modelCatalogError: undefined } }));
			} catch (error) {
				update(s => ({ ...s, state: { ...s.state, modelCatalogError: error instanceof Error ? error.message : String(error) } }));
			}
		})();
		catalogRequest.current = request;
		try { await request; } finally { if (catalogRequest.current === request) catalogRequest.current = undefined; }
	}, [current, update]);
	useEffect(() => {
		ownerRef.current = owner;
		const rpc = new CodexRpc(); rpcRef.current = rpc;
		const selected = targetRef.current;
		requests.current.clear(); replies.current.clear(); submitting.current = undefined; submittedModel.current = undefined; catalogRequest.current = undefined;
		let live = true, ready = false;
		let threadId = selected.codexThreadId;
		const buffered: CodexEvent[] = [];
		const onEvent = (event: CodexEvent) => {
			if (!live || !current()) return;
			if (!ready && event.method !== "bridge/exit") { buffered.push(event); return; }
			if (event.params.threadId && event.params.threadId !== threadId) return;
			if (event.method === "thread/settings/updated") {
				const effective = readEffectivePermissions(event.params.threadSettings);
				update(s => ({ ...s, state: { ...s.state, codexPermissions: { ...s.state.codexPermissions, effective } } }));
				return;
			}
			if (event.id !== undefined) {
				const key = JSON.stringify(event.id);
				if (requests.current.has(key) || replies.current.has(key)) return;
				const dialog = codexDialog(event);
				if (!dialog) { void rpc.reject(event.id).catch(fail); update(s => ({ ...s, state: { ...s.state, notices: [...s.state.notices, { id: key, kind: "warning", text: productMessage("runtimeContent:codexRequestedAnUnsupportedInteractionTheEngineHas") }] } })); return; }
				requests.current.set(key, event);
				if (event.method === "item/fileChange/requestApproval" && event.params.itemId) {
					const message = snapshotRef.current.state.messages.find(message => message.id === `codex:${String(event.params.turnId)}:${String(event.params.itemId)}`);
					const tool = message?.blocks.find(block => block.kind === "tool");
					if (tool?.kind === "tool") dialog.message = [dialog.message, tool.argsText].filter(Boolean).join("\n\n");
				}
				update(s => ({ ...s, state: { ...s.state, dialogs: [...(s.state.dialogs ?? []), dialog] } })); return;
			}
			if (event.method === "serverRequest/resolved") requests.current.delete(JSON.stringify(event.params.requestId));
			if (event.method === "turn/completed" || event.method === "bridge/exit") requests.current.clear();
			update(s => {
				const startedState = event.method === "turn/started" && submittedModel.current ? { ...s.state, runtimeModel: submittedModel.current } : s.state;
				const reduced = applyCodexModelEvent(codexReduce(startedState, event), event);
				// A late completion cannot hide the reconnect action after an uncertain write.
				const state = s.phase === "error" && !reduced.lastError ? { ...reduced, lastError: s.state.lastError } : reduced;
				return { ...s, ...(event.method === "bridge/exit" ? { phase: "error" as const } : {}), elapsedMs: event.method === "turn/completed" && s.state.activeRun ? s.elapsedMs + Date.now() - s.state.activeRun.startedAt : s.elapsedMs, state };
			});
			if (event.method === "turn/started") submittedModel.current = undefined;
		};
		const off = rpc.onEvent(onEvent);
		const started = previousStop.current.then(async () => {
			if (!live) return;
			await rpc.start(selected.cwd, selected.id, undefined, true);
			if (!live) return;
			const support = await readPermissionSupport(rpc, /Win/i.test(navigator.platform));
			if (!live) return;
			const result = await rpc.request<Record<string, unknown>>(threadId ? "thread/resume" : "thread/start", { ...(threadId ? { threadId } : { cwd: selected.cwd }), ...codexPermissionParams(selected.codexPermissionMode) });
			if (!live || !current()) return;
			const thread = record(result.thread);
			if (typeof thread.id !== "string") throw new Error(productMessage("runtimeContent:codexDidNotReturnAValidChatId"));
			threadId = thread.id;
			const unique = await hydrateCodexTurns(rpc, threadId, result, () => live && current());
			if (!live || !current()) return;
			const runtimeModel = codexModel(result.model, result.modelProvider);
			update(s => ({ ...s, phase: "ready", threadId, touched: !!selected.codexThreadId, state: codexSelectionState({ ...empty.state, codexPermissions: { mode: selected.codexPermissionMode, fullAccessConfirmed: selected.codexFullAccessConfirmed, effective: readEffectivePermissions(result), support }, messages: codexHistory(unique) }, [], runtimeModel, selected.codexSelection, typeof result.reasoningEffort === "string" ? result.reasoningEffort : undefined) }));
			ready = true; buffered.splice(0).forEach(onEvent);
			void refreshModels();
		});
		void started.catch(error => { if (live) fail(error); });
		return () => {
			live = false; off(); if (ownerRef.current === owner) ownerRef.current = undefined;
			previousStop.current = started.catch(() => undefined).then(() => rpc.stop()).catch(() => undefined);
		};
	}, [owner, current, update, fail, empty, refreshModels]);
	const actions = useMemo<PiSessionActions>(() => ({
		async prompt(text, images, delivery) {
			const rpc = rpcRef.current, s = snapshotRef.current;
			if (!current() || !rpc || s.phase !== "ready" || !s.threadId || s.state.stopping || submitting.current || !text.trim()) return false;
			if (s.pending || permissionBlockReason(s.state.codexPermissions, targetRef.current.cwd)) return false;
			if (images?.length) { update(s => ({ ...s, state: { ...s.state, lastError: productMessage("runtimeContent:imageAttachmentsAreNotYetSupportedInCodex") } })); return false; }
			let submission: ReturnType<typeof codexInput>;
			try { submission = codexInput(s.threadId, text, s.state.isStreaming, s.state.activeRun?.turnId, delivery, s.state.codexSelection); }
			catch (error) { update(s => ({ ...s, state: { ...s.state, lastError: error instanceof Error ? error.message : String(error) } })); return false; }
			const steering = submission.method === "turn/steer";
			if (!steering) submittedModel.current = s.state.model;
			update(s => ({ ...s, touched: true, pending: true, state: { ...s.state, lastError: undefined, notices: s.state.notices.filter(notice => notice.id !== "codex-steer" && notice.id !== "codex-steer-rejected"), ...(!steering ? { isStreaming: true, lastOutcome: undefined, pendingPrompt: { id: crypto.randomUUID(), userMessage: { id: crypto.randomUUID(), role: "user" as const, blocks: [{ kind: "text" as const, text }] } } } : {}) } }));
			const request = rpc.request(submission.method, submission.params); submitting.current = request;
			try {
				await request;
				if (steering) update(s => s.state.activeRun?.turnId === submission.params.expectedTurnId ? { ...s, state: { ...s.state, notices: [...s.state.notices.filter(notice => notice.id !== "codex-steer"), { id: "codex-steer", kind: "info", text: productMessage("runtimeContent:steeringMessageSubmittedCodexWillProcessItIn") }] } } : s);
				return current();
			}
			catch (error) {
				if (steering && error instanceof CodexRpcError && [-32600, -32601, -32602].includes(error.code)) update(s => ({ ...s, state: { ...s.state, notices: [...s.state.notices, { id: "codex-steer-rejected", kind: "warning", text: productMessage("flow:steeringFailed", { detail: error.message }) }] } }));
				else { fail(error); if (!steering) update(s => ({ ...s, state: { ...s.state, isStreaming: false, activeRun: undefined, pendingPrompt: undefined } })); }
				return false;
			}
			finally { if (current()) { submitting.current = undefined; update(s => ({ ...s, pending: false })); } }
		},
		async abort() {
			if (!current()) return;
			update(s => ({ ...s, state: { ...s.state, stopping: true } }));
			try {
				if (!snapshotRef.current.state.activeRun?.turnId) await submitting.current;
				const deadline = Date.now() + 5000;
				while (current() && snapshotRef.current.state.isStreaming && !snapshotRef.current.state.activeRun?.turnId && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
				if (current() && snapshotRef.current.state.isStreaming && !snapshotRef.current.state.activeRun?.turnId) throw new Error(productMessage("runtimeContent:noCodexTurnIdHasArrivedReconnectTo"));
				const s = snapshotRef.current;
				if (current() && s.state.activeRun?.turnId) await rpcRef.current?.request("turn/interrupt", { threadId: s.threadId, turnId: s.state.activeRun.turnId });
			} catch (error) { if (snapshotRef.current.state.isStreaming) fail(error); }
			finally { update(s => ({ ...s, state: { ...s.state, stopping: false } })); }
		},
		async replyDialog(id, reply) {
			const event = requests.current.get(id), rpc = rpcRef.current;
			if (!current() || !rpc || !event || event.id === undefined || replies.current.has(id)) return false;
			replies.current.add(id);
			update(s => ({ ...s, state: { ...s.state, dialogs: s.state.dialogs?.map(d => d.id === id ? { ...d, sending: true } : d) } }));
			try { await rpc.respond(event.id, codexReply(event, reply)); requests.current.delete(id); update(s => ({ ...s, state: { ...s.state, dialogs: s.state.dialogs?.filter(d => d.id !== id) } })); return current(); }
			catch { update(s => ({ ...s, phase: "error", state: { ...s.state, dialogs: s.state.dialogs?.map(d => d.id === id ? { ...d, error: productMessage("runtimeContent:theReplyOutcomeIsUnknownReconnectToCheck") } : d) } })); return false; }
		},
		getCommands: async () => [], rewind: async () => false, captureEdit: async () => undefined, validateEdit: async () => undefined,
		clearQueue: async () => {}, updateQueuedMessage: async () => false,
		setModel: async model => {
			if (!current() || snapshotRef.current.phase !== "ready" || snapshotRef.current.pending) return false;
			const state = selectCodexModel(snapshotRef.current.state, model);
			if (!state) return false;
			update(s => ({ ...s, state })); return true;
		},
		setThinkingLevel: async level => { if (current() && snapshotRef.current.phase === "ready" && !snapshotRef.current.pending) update(s => ({ ...s, state: selectCodexEffort(s.state, level) })); },
		setWebSearch: async () => {},
		clearError: () => update(s => ({ ...s, state: { ...s.state, lastError: undefined } })),
	}), [current, update, fail]);
	const reconnect = useCallback(() => { if (!snapshotRef.current.state.isStreaming || snapshotRef.current.phase === "error") setRevision(value => value + 1); }, []);
	const canNavigate = useCallback(() => !snapshotRef.current.pending && !snapshotRef.current.state.isStreaming && !snapshotRef.current.state.stopping && !submitting.current, []);
	return useMemo(() => ({ owner, phase: snapshot.phase, loading: snapshot.phase === "loading", isCurrent: current, canNavigate, state: snapshot.state, connected: snapshot.phase === "ready", rawLines: [], actions, sessionFile: undefined, codexThreadId: snapshot.touched ? snapshot.threadId : undefined, loadedId: snapshot.threadId ? target.id : undefined, loadedConfig: undefined, pending: !!snapshot.pending, elapsedMs: snapshot.elapsedMs, reconnect, refreshModels, refreshPermissions, setPermissionMode }), [owner, snapshot, current, canNavigate, actions, target.id, reconnect, refreshModels, refreshPermissions, setPermissionMode]);
}
