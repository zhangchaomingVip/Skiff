import { message as productMessage } from "../i18n/message";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ClaudeRpc } from "../rpc/ClaudeRpc";
import { claudeHistory, claudeReduce, claudeSnapshot } from "./claudeState";
import type { EngineSession } from "./engine";
import type { PiSessionActions, SessionTarget } from "./usePiSession";
import { initialSessionState, type SessionState } from "./types";

let generation = 0;
export function useClaudeSession(target: SessionTarget): EngineSession {
	const [revision, setRevision] = useState(0);
	const [rawLines, setRawLines] = useState<string[]>([]);
	const owner = useMemo(() => ({ id: target.id, cwd: target.cwd, generation: ++generation }), [target.id, target.cwd, revision]);
	const ownerRef = useRef(owner); ownerRef.current = owner;
	const targetRef = useRef(target); targetRef.current = target;
	const empty = useMemo(() => ({ owner, phase: "loading" as "loading" | "ready" | "error", state: { ...initialSessionState, engine: "claude", claudeSelection: targetRef.current.claudeSelection } as SessionState, sessionId: targetRef.current.claudeSessionId, pending: false, elapsedMs: targetRef.current.elapsedMs ?? 0 }), [owner]);
	const [saved, setSaved] = useState(empty);
	const snapshot = saved.owner === owner ? saved : empty;
	const currentValue = useRef(snapshot); currentValue.current = snapshot;
	const rpcRef = useRef<ClaudeRpc>();
	const stopping = useRef(Promise.resolve());
	const current = useCallback(() => ownerRef.current === owner, [owner]);
	const update = useCallback((change: (value: typeof empty) => typeof empty) => { if (!current()) return; const next = change(currentValue.current); currentValue.current = next; setSaved(next); }, [current]);
	const fail = useCallback((error: unknown) => update(value => ({ ...value, phase: "error", pending: false, state: claudeReduce(value.state, { method: "disconnected", params: { message: error instanceof Error ? error.message : productMessage("runtimeContent:claudeConnectionFailed") } }) })), [update]);
	useEffect(() => {
		const rpc = new ClaudeRpc(); rpcRef.current = rpc;
		let live = true;
		const off = rpc.onEvent(event => {
			if (!live) return;
			update(value => ({ ...value, ...(event.method === "disconnected" ? { phase: "error" as const } : {}), ...(event.method === "snapshot" && typeof event.params.sessionId === "string" ? { sessionId: event.params.sessionId } : {}), elapsedMs: event.method === "result" && value.state.activeRun ? value.elapsedMs + Date.now() - value.state.activeRun.startedAt : value.elapsedMs, state: claudeReduce(value.state, event) }));
		});
		// Claude's SDK/CLI errors go to stderr; surface them the same way pi does so a
		// dropped connection (and a reconnect that keeps failing) is diagnosable.
		const offStderr = listen<string>(`rpc-stderr://${rpc.instanceId}`, (e) => {
			if (live && e.payload) setRawLines((prev) => [...prev.slice(-499), `[stderr] ${e.payload}`]);
		});
		setRawLines([]);
		const started = stopping.current.then(async () => {
			if (!live) return;
			const selected = targetRef.current;
			const executable = await rpc.start(selected.cwd, selected.id);
			if (!live) return;
			const value = await rpc.request<Record<string, unknown>>("initialize", { cwd: selected.cwd, executable, sessionId: selected.claudeSessionId, selection: selected.claudeSelection });
			if (live) update(previous => ({ ...previous, phase: "ready", state: { ...claudeSnapshot(previous.state, value), messages: claudeHistory(Array.isArray(value.history) ? value.history : []) } }));
		});
		void started.catch(error => { if (live) fail(error); });
		return () => { live = false; off(); void offStderr.then((unlisten) => unlisten()); void rpc.stop().catch(() => {}); stopping.current = started.catch(() => {}).then(() => rpc.stop()).catch(() => {}); };
	}, [owner, update, fail]);
	const invoke = useCallback(async (method: string, params: Record<string, unknown> = {}) => {
		const rpc = rpcRef.current;
		if (!current() || !rpc || currentValue.current.phase !== "ready") return undefined;
		try { return await rpc.request<Record<string, unknown>>(method, params); }
		catch (error) { fail(error); return undefined; }
	}, [current, fail]);
	const select = useCallback(async (selection: SessionState["claudeSelection"]) => {
		if (currentValue.current.pending || currentValue.current.state.isStreaming) return false;
		update(value => ({ ...value, pending: true }));
		const result = await invoke("select", { selection });
		if (result) update(value => ({ ...value, state: claudeSnapshot(value.state, result) }));
		update(value => ({ ...value, pending: false })); return !!result;
	}, [invoke, update]);
	const actions = useMemo<PiSessionActions>(() => ({
		async prompt(text, images) {
			if (currentValue.current.pending || currentValue.current.state.isStreaming) return false;
			update(value => ({ ...value, pending: true }));
			const result = await invoke("prompt", { text, images });
			update(value => ({ ...value, pending: false })); return !!result;
		},
		async abort() { update(value => ({ ...value, state: { ...value.state, stopping: true } })); await invoke("interrupt"); },
		async replyDialog(id, reply) {
			update(value => ({ ...value, state: { ...value.state, dialogs: value.state.dialogs?.map(dialog => dialog.id === id ? { ...dialog, sending: true } : dialog) } }));
			return !!await invoke("reply", { id, reply });
		},
		setModel: model => select({ model: model.id || undefined }),
		async setThinkingLevel(effort) { await select({ ...currentValue.current.state.claudeSelection, effort }); },
		getCommands: async () => [], rewind: async () => false, captureEdit: async () => undefined, validateEdit: async () => undefined,
		clearQueue: async () => {}, updateQueuedMessage: async () => false, setWebSearch: async () => {},
		clearError: () => update(value => ({ ...value, state: { ...value.state, lastError: undefined } })),
	}), [invoke, select, update]);
	const refreshModels = useCallback(async () => { if (currentValue.current.pending || currentValue.current.state.isStreaming) return; const result = await invoke("refresh"); if (result) update(value => ({ ...value, state: claudeSnapshot(value.state, result) })); }, [invoke, update]);
	const canNavigate = useCallback(() => !currentValue.current.pending && !currentValue.current.state.isStreaming && !currentValue.current.state.stopping, []);
	const reconnect = useCallback(() => { if (canNavigate() || currentValue.current.phase === "error") setRevision(value => value + 1); }, [canNavigate]);
	return useMemo(() => ({ owner, phase: snapshot.phase, loading: snapshot.phase === "loading", state: snapshot.state, connected: snapshot.phase === "ready", isCurrent: current, canNavigate, actions, rawLines, loadedId: snapshot.phase !== "loading" && (snapshot.phase === "ready" || snapshot.sessionId) ? target.id : undefined, loadedConfig: undefined, sessionFile: undefined, claudeSessionId: snapshot.sessionId, pending: snapshot.pending, elapsedMs: snapshot.elapsedMs, reconnect, refreshModels }), [owner, snapshot, current, canNavigate, actions, target.id, reconnect, refreshModels, rawLines]);
}
