import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePiSession, type SessionTarget } from "./usePiSession";
import type { RuntimeOffer } from "./modelOffers";
import type { ProvidersConfig } from "./useProviders";
import { deriveTitleMetadata } from "./conversationDisplay";
import { buildTitlePrompt, generateConversationTitle, loadTitleModelSelection, titleSummaryNeeded } from "./titleGeneration";
import { useRuntimeRoutes } from "./useRuntimeRoutes";
import { conversationStatus } from "./sessionStatus";
import { snapshotsForMessages } from "./routeSnapshot";
import { performancesForMessages } from "./turnPerformance";
import { isArchived, type Conversation, type Project } from "./workspace";

import { useClaudeSession } from "./useClaudeSession";
import { useCodexSession } from "./useCodexSession";
import type { EngineSession } from "./engine";
import { permissionBlockReason } from "./codexPermissions";

type PiSession = EngineSession & ReturnType<typeof useRuntimeRoutes>;
type Configuration = { config?: ProvidersConfig; ready: boolean; deferReload?: boolean };
const sessionKey = (target: SessionTarget) => JSON.stringify([target.id, target.cwd, target.engine ?? "pi"]);

/** Runs independently of the visible transcript, including metadata persistence. */
type RuntimeProps = {
	target: SessionTarget;
	chat: Conversation;
	offers: readonly RuntimeOffer[];
	configuration: Configuration;
	report: (key: string, session: PiSession) => void;
	updateChat: (id: string, patch: Partial<Conversation>) => void;
};
function PiRuntime(props: RuntimeProps) {
	const { target, chat, offers, configuration, updateChat } = props;
	const base = usePiSession(target, offers, configuration);
	const routes = useRuntimeRoutes(base, chat, offers, configuration, updateChat);
	const session = useMemo(() => ({ ...base, ...routes }), [base, routes]);
	return <RuntimeMetadata {...props} session={session} />;
}
function CodexRuntime(props: RuntimeProps) {
	const base = useCodexSession(props.target);
	const session = useMemo<PiSession>(() => ({ ...base, modelBlocked: permissionBlockReason(base.state.codexPermissions, props.target.cwd), modelNotice: undefined, setModelNotice: () => undefined, needsConfirmation: !!base.state.dialogs?.length }), [base, props.target.cwd]);
	return <RuntimeMetadata {...props} session={session} />;
}
function ClaudeRuntime(props: RuntimeProps) {
	const base = useClaudeSession(props.target);
	const session = useMemo<PiSession>(() => ({ ...base, modelBlocked: undefined, modelNotice: undefined, setModelNotice: () => undefined, needsConfirmation: !!base.state.dialogs?.length }), [base]);
	return <RuntimeMetadata {...props} session={session} />;
}
function SessionRuntime(props: RuntimeProps) { return props.target.engine === "claude" ? <ClaudeRuntime {...props} /> : props.target.engine === "codex" ? <CodexRuntime {...props} /> : <PiRuntime {...props} />; }
function RuntimeMetadata({ target, chat, offers, report, updateChat, session }: RuntimeProps & { session: PiSession }) {
	useEffect(() => { report(sessionKey(target), session); }, [target.id, target.cwd, session, report]);
	const latest = useRef({ chat, offers, updateChat });
	latest.current = { chat, offers, updateChat };
	useEffect(() => {
		if (!session.isCurrent() || session.loadedId !== target.id) return;
		const { chat, offers, updateChat } = latest.current;
		const { state } = session;
		const firstUser = state.messages.find((message) => message.role === "user");
		const title = deriveTitleMetadata(state.messages);
		const patch: Partial<Conversation> = {
			...(chat.engine === "claude" ? { claudeSelection: state.claudeSelection, ...(session.claudeSessionId ? { claudeSessionId: session.claudeSessionId } : {}) } : {}),
			...(chat.engine === "codex" ? { codexSelection: state.codexSelection, codexPermissionMode: state.codexPermissions?.mode, codexFullAccessConfirmed: state.codexPermissions?.fullAccessConfirmed } : {}),
			...(session.sessionFile ? { sessionFile: session.sessionFile } : {}),
			...(session.codexThreadId ? { codexThreadId: session.codexThreadId } : {}),
			hasMessages: !!firstUser || !!session.codexThreadId || !!session.claudeSessionId,
			...(!chat.customTitle ? title : {}),
			elapsedMs: session.elapsedMs,
		};
		const selected = chat.selectedModel;
		const alias = offers.find((offer) => offer.providerKey === selected?.provider && offer.modelId === selected.id)?.alias?.trim();
		if (chat.modelAlias !== alias) patch.modelAlias = alias;
		const routeSnapshots = snapshotsForMessages(state.messages);
		if (JSON.stringify(chat.routeSnapshots) !== JSON.stringify(routeSnapshots)) patch.routeSnapshots = routeSnapshots;
		const turnPerformances = performancesForMessages(state.messages);
		if (JSON.stringify(chat.turnPerformances) !== JSON.stringify(turnPerformances)) patch.turnPerformances = turnPerformances;
		updateChat(target.id, patch);
	}, [session.isCurrent, session.loadedId, session.sessionFile, session.codexThreadId, session.elapsedMs, session.state.messages, session.state.model, session.state.codexSelection, session.state.claudeSelection, session.claudeSessionId, session.state.codexPermissions?.mode, session.state.codexPermissions?.fullAccessConfirmed, target.id]);
	// After the first reply of a freshly started conversation settles, ask the
	// configured title model for a summary title. Restored history never sees a
	// streaming transition, so old chats keep their derived titles.
	const titleRun = useRef({ observed: false, attempted: false });
	useEffect(() => {
		if (!session.isCurrent() || session.loadedId !== target.id) return;
		if (session.state.isStreaming || session.state.activeRun) {
			titleRun.current.observed = true;
			return;
		}
		if (!titleRun.current.observed || titleRun.current.attempted) return;
		titleRun.current.observed = false;
		const { chat } = latest.current;
		if (chat.customTitle || (chat.engine !== undefined && chat.engine !== "pi")) return;
		if (!titleSummaryNeeded(session.state.messages)) return;
		const prompt = buildTitlePrompt(session.state.messages);
		if (!prompt) return;
		const selection = loadTitleModelSelection();
		if (!selection.primary && !selection.fallback) return;
		titleRun.current.attempted = true;
		const chatId = target.id;
		void generateConversationTitle({ prompt, offers: latest.current.offers, selection })
			.then((title) => { if (title && !latest.current.chat.customTitle) latest.current.updateChat(chatId, { title, titleSource: "generated", customTitle: true }); })
			.catch(() => undefined);
	}, [session.isCurrent, session.loadedId, session.state.isStreaming, session.state.activeRun, session.state.messages, target.id]);
	return null;
}

/** Open conversations own separate hooks/processes; navigation only selects a projection. */
export function usePiSessions(activeId: string | undefined, chats: Conversation[], projects: Project[], offers: readonly RuntimeOffer[], configuration: Configuration, updateChat: (id: string, patch: Partial<Conversation>) => void) {
	const emptyBase = usePiSession();
	const empty = useMemo<PiSession>(() => ({ ...emptyBase, modelBlocked: undefined, modelNotice: undefined, setModelNotice: () => undefined, needsConfirmation: false }), [emptyBase]);
	const updateRef = useRef(updateChat); updateRef.current = updateChat;
	const update = useCallback((id: string, patch: Partial<Conversation>) => updateRef.current(id, patch), []);
	const [sessions, setSessions] = useState<Map<string, PiSession>>(() => new Map());
	const visited = useRef(new Set<string>());
	const targets = chats.flatMap((chat) => {
		const project = projects.find((item) => item.id === chat.projectId);
		return project && !isArchived(chat) ? [{ chat, target: { id: chat.id, cwd: project.path, engine: chat.engine, claudeSelection: chat.claudeSelection, claudeSessionId: chat.claudeSessionId, codexSelection: chat.codexSelection, codexPermissionMode: chat.codexPermissionMode, codexFullAccessConfirmed: chat.codexFullAccessConfirmed, codexThreadId: chat.codexThreadId, sessionFile: chat.hasMessages ? chat.sessionFile : undefined, elapsedMs: chat.elapsedMs, model: chat.selectedModel, routeSnapshots: chat.routeSnapshots, turnPerformances: chat.turnPerformances } satisfies SessionTarget }] : [];
	});
	const activeTarget = targets.find(({ chat }) => chat.id === activeId)?.target;
	const activeKey = activeTarget ? sessionKey(activeTarget) : undefined;
	const selection = useRef(activeKey);
	selection.current = activeKey;
	if (activeKey) visited.current.add(activeKey);
	const validKeys = new Set(targets.map(({ target }) => sessionKey(target)));
	for (const key of visited.current) if (!validKeys.has(key)) visited.current.delete(key);
	useEffect(() => {
		setSessions((previous) => {
			if ([...previous.keys()].every((key) => validKeys.has(key))) return previous;
			return new Map([...previous].filter(([key]) => validKeys.has(key)));
		});
	}, [chats, projects]);
	const report = useCallback((key: string, session: PiSession) => {
		setSessions((previous) => {
			if (previous.get(key) === session) return previous;
			return new Map(previous).set(key, session);
		});
	}, []);
	const candidate = activeKey ? sessions.get(activeKey) : undefined;
	const selected = candidate?.isCurrent() ? candidate : undefined;
	const placeholder = useMemo(() => ({ ...empty, owner: { id: activeTarget?.id, cwd: activeTarget?.cwd, generation: empty.owner.generation }, loading: !!activeKey }), [empty, activeKey]);
	const current = selected ?? placeholder;
	// App callbacks are scoped to the selection, while runtime callbacks continue in the background.
	const isCurrent = useCallback(() => selection.current === activeKey && current.isCurrent(), [activeKey, current.isCurrent]);
	const session = useMemo(() => ({ ...current, isCurrent }), [current, isCurrent]);
	const opened = targets.filter(({ target }) => visited.current.has(sessionKey(target)));
	const runningIds = new Set(opened.filter(({ target }) => {
		const runtime = sessions.get(sessionKey(target));
		return runtime && (runtime.pending || runtime.state.isStreaming || !!runtime.state.activeRun);
	}).map(({ target }) => target.id));
	// File-change refreshes follow actual agent runs, not model selection or
	// other pending configuration requests that also lock the conversation UI.
	const agentRunningIds = new Set(opened.filter(({ target }) => {
		const runtime = sessions.get(sessionKey(target));
		return runtime && (runtime.state.isStreaming || !!runtime.state.activeRun);
	}).map(({ target }) => target.id));
	const statuses = new Map(opened.flatMap(({ target }) => {
		const runtime = sessions.get(sessionKey(target));
		return runtime?.isCurrent() ? [[target.id, conversationStatus({ needsConfirmation: runtime.needsConfirmation, error: runtime.state.lastError, running: runningIds.has(target.id) })] as const] : [];
	}));
	const messages = new Map(opened.flatMap(({ target }) => { const runtime = sessions.get(sessionKey(target)); return runtime?.isCurrent() ? [[target.id, runtime.state.messages] as const] : []; }));
	const canClose = (id: string) => {
		const target = targets.find((item) => item.target.id === id)?.target;
		const runtime = target ? sessions.get(sessionKey(target)) : undefined;
		return !runtime || (!runtime.loading && runtime.canNavigate());
	};
	const runtimes = opened.map(({ chat, target }) => <SessionRuntime key={sessionKey(target)} target={target} chat={chat} offers={offers} configuration={configuration} report={report} updateChat={update} />);
	return { session, runtimes, runningIds, agentRunningIds, statuses, messages, canClose };
}
