import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChatMessage, ModelInfo, SessionState } from "../chat/types";
import { groupTurns, supersededReplyIds, turnContentTails } from "../chat/turns";
import { MessageItem } from "./MessageItem";
import { Icon } from "./Icon";
import type { MessageReveal } from "../chat/useConversationSearch";
import { RequestFailure } from "./RequestFailure";
import { WaitingReply } from "./WaitingReply";
import { aggregateTurnProcess, turnDurationLabel } from "../chat/turnProcess";

/** Scrolling transcript with an auto-follow anchor at the bottom. */
export function MessageList({ runStartedAt, retryAttempts, messages, pendingPrompt, activeTurnId, projectName, running, onSuggestion, followSignal, onEdit, onContinue, continuing, lastOutcome, readOnly = false, revealTurn, revealMessage }: { runStartedAt?: number; retryAttempts?: SessionState["retryAttempts"]; onEdit?: (message: ChatMessage) => void; onContinue?: () => void; continuing?: boolean; lastOutcome?: SessionState["lastOutcome"]; revealMessage?: MessageReveal; revealTurn?: { turnId: string; requestKey: string }; messages: ChatMessage[]; pendingPrompt?: SessionState["pendingPrompt"]; activeTurnId?: string; projectName?: string; running: boolean; models: ModelInfo[]; model?: ModelInfo; onSuggestion: (text: string) => void; followSignal: number; readOnly?: boolean }) {
	useTranslation("shellContent");
	const scrollRef = useRef<HTMLDivElement>(null);
	const followingRef = useRef(true);
	const [away, setAway] = useState(false);
	const [unread, setUnread] = useState(false);
	const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set());
	const displayMessages = useMemo(() => pendingPrompt?.userMessage ? [...messages, pendingPrompt.userMessage] : messages, [messages, pendingPrompt?.userMessage]);
	const turns = useMemo(() => groupTurns(displayMessages), [displayMessages]);
	const superseded = useMemo(() => supersededReplyIds(displayMessages), [displayMessages]);
	// Tool calls produce multiple pi messages, but their reply shares one visual container.
	const replyRows = useMemo(() => {
		const rows: { key: string; assistant: boolean; indices: number[] }[] = [];
		displayMessages.forEach((message, index) => {
			const previous = rows[rows.length - 1];
			if (message.role === "assistant" && previous?.assistant && previous.key === turns[index].turnId) previous.indices.push(index);
			else rows.push({ key: message.role === "user" ? message.id : turns[index].turnId, assistant: message.role === "assistant", indices: [index] });
		});
		return rows;
	}, [displayMessages, turns]);
	const processTurnId = activeTurnId ?? (running ? turns[turns.length - 1]?.turnId : undefined);
	const process = useMemo(() => aggregateTurnProcess(displayMessages, { running, activeTurnId: processTurnId }), [displayMessages, running, processTurnId]);
	const revealProcess = useCallback((turnId: string) => setExpandedGroups((list) => new Set([...list, ...process.groups.filter((group) => group.turnId === turnId).map((group) => group.id)])), [process]);
	const setProcessExpanded = useCallback((id: string, expanded: boolean) => setExpandedGroups((list) => {
		const next = new Set(list);
		if (expanded) next.add(id); else next.delete(id);
		return next;
	}), []);
	const messagesByTurn = useMemo(() => {
		const grouped = new Map<string, ChatMessage[]>();
		displayMessages.forEach((message, index) => {
			const id = turns[index].turnId;
			const turn = grouped.get(id);
			if (turn) turn.push(message);
			else grouped.set(id, [message]);
		});
		return grouped;
	}, [displayMessages, turns]);
	// pi may finish a turn with an empty assistant message carrying only usage.
	// Keep its footer on the last content step so it does not create a separate row.
	const turnTails = useMemo(() => turnContentTails(displayMessages, turns), [displayMessages, turns]);
	const lastAssistant = turnTails.get(turns[turns.length - 1]?.turnId);
	const waitingForAssistant = running && activeTurnId !== undefined && (pendingPrompt !== undefined || (displayMessages[displayMessages.length - 1]?.role === "user" && turns[turns.length - 1]?.turnId === activeTurnId));
	// A new request key lets history search reveal the same turn again later.
	useEffect(() => { if (revealTurn) revealProcess(revealTurn.turnId); }, [revealTurn?.turnId, revealTurn?.requestKey]);
	const scrollBottom = () => {
		followingRef.current = true; setAway(false); setUnread(false);
		const el = scrollRef.current;
		el?.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
	};
	useEffect(() => { scrollBottom(); }, [followSignal]);

	useEffect(() => {
		if (!followingRef.current) { setUnread(true); return; }
		// One update per frame; smooth animation is reserved for explicit jumps.
		const frame = requestAnimationFrame(() => { const el = scrollRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "instant" }); });
		return () => cancelAnimationFrame(frame);
	}, [displayMessages, waitingForAssistant, retryAttempts]);

	useEffect(() => {
		if (!revealMessage) return;
		const index = displayMessages.findIndex((message) => message.id === revealMessage.messageId);
		if (index < 0) return;
		followingRef.current = false;
		revealProcess(turns[index].turnId);
		const message = displayMessages[index];
		const matchingKey = message.blocks.findIndex((block) => block.kind === "text" && block.text.toLocaleLowerCase().includes(revealMessage.query.toLocaleLowerCase()));
		const hidden = process.presentation.get(message.id)?.hidden.has(matchingKey);
		const target = matchingKey >= 0 ? `[data-${hidden ? "process" : "reply"}-text="${CSS.escape(`${message.id}:${matchingKey}`)}"]` : `[data-message-id="${CSS.escape(message.id)}"]`;
		const frame = requestAnimationFrame(() => {
			const root = scrollRef.current;
			(root?.querySelector(target) ?? root?.querySelector(`[data-message-id="${CSS.escape(message.id)}"]`))?.scrollIntoView({ block: "center" });
		});
		return () => cancelAnimationFrame(frame);
	}, [revealMessage?.requestKey]);

	if (displayMessages.length === 0 && !waitingForAssistant) {
		if (readOnly) return <div className="messages archive-empty"><p>{uiI18n.t("shellContent:thisArchiveHasNoMessages")}</p></div>;
		return (
			<div className="messages">
				<div className="empty">
					<div className="empty-symbol"><Icon name="spark" size={28} /></div>
					<p className="empty-eyebrow">{uiI18n.t("shellContent:startWithAnIdea")}</p>
					<h1>{uiI18n.t("shellContent:whatWouldYouLikeToDoToday")}</h1>
					<p className="empty-description">{uiI18n.t("shellContent:writeCodeExploreIdeasAndBringThemToLife")}</p>
					{projectName && <span className="empty-project"><Icon name="folder" size={15} />{projectName}</span>}
					<div className="suggestions">
						<button onClick={() => onSuggestion(uiI18n.t("shellContent:helpMeUnderstandThisProjectsStructureAndCoreModules")) }><Icon name="folder" /><strong>{uiI18n.t("shellContent:exploreTheProject")}</strong><span>{uiI18n.t("shellContent:understandItsStructureAndCoreModules")}</span></button>
						<button onClick={() => onSuggestion(uiI18n.t("shellContent:checkThisProjectForPotentialProblemsAndSuggestImprovements")) }><Icon name="search" /><strong>{uiI18n.t("shellContent:reviewCode")}</strong><span>{uiI18n.t("shellContent:findProblemsAndImproveTheImplementation")}</span></button>
						<button onClick={() => onSuggestion(uiI18n.t("shellContent:helpMeImplementANewFeature")) }><Icon name="code" /><strong>{uiI18n.t("shellContent:buildAFeature")}</strong><span>{uiI18n.t("shellContent:turnAnIdeaIntoWorkingCode")}</span></button>
					</div>
					<p className="empty-tip">{uiI18n.t("shellContent:chooseASuggestionAddDetailsThenPressEnterTo")}</p>
				</div>
			</div>
		);
	}

	const messageItems = displayMessages.map((message, index) => (
		<Fragment key={message.id}><MessageItem runStartedAt={runStartedAt} onEdit={onEdit} onContinue={onContinue} continuing={continuing} turnOutcome={(() => { const group = messagesByTurn.get(turns[index].turnId) ?? []; const final = [...group].reverse().find((entry) => entry.role === "assistant"); return group.find((entry) => entry.turnResult)?.turnResult ?? (lastOutcome?.turnId === turns[index].turnId ? lastOutcome.reason : final?.stopReason); })()} searchQuery={revealMessage?.messageId === message.id ? revealMessage.query : undefined} key={message.id} message={message} superseded={superseded.has(message.id)} processPresentation={process.presentation.get(message.id)} processDuration={turnDurationLabel(messagesByTurn.get(turns[index].turnId) ?? [])} expandedGroups={expandedGroups} onExpandedChange={setProcessExpanded} turnMessages={message.role === "assistant" && turnTails.get(turns[index].turnId) === index ? messagesByTurn.get(turns[index].turnId) : undefined} compact={message.role === "assistant" && displayMessages[index - 1]?.role === "assistant"} running={running} turnRunning={running && turns[index].turnId === processTurnId} turnHead={turns[index].head} isLast={message.role === "assistant" ? index === lastAssistant && displayMessages[displayMessages.length - 1]?.role === "assistant" : index === displayMessages.length - 1} readOnly={readOnly} />
		{(() => {
			const retries = retryAttempts?.filter((retry) => retry.afterMessageId === message.id) ?? [];
			if (retries.length) return retries.map((retry) => <RequestFailure key={retry.id} error={retry.error || message.errorMessage || uiI18n.t("shellContent:unknownError")} retry={retry} onRetry={!readOnly && !running && index === displayMessages.length - 1 ? onContinue : undefined} disabled={continuing} />);
			return message.errorMessage ? <RequestFailure error={message.errorMessage} onRetry={!readOnly && !running && index === displayMessages.length - 1 ? onContinue : undefined} disabled={continuing} /> : undefined;
		})()}
		</Fragment>
	));
	return (
		<div className="transcript">
		<div className="messages" ref={scrollRef} onScroll={() => { const el = scrollRef.current; if (el) { followingRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; setAway(!followingRef.current); if (followingRef.current) setUnread(false); } }}>
			{replyRows.map((row) => row.assistant
				? <article key={row.key} className="assistant-reply" data-turn-id={row.key} aria-label={uiI18n.t("shellContent:skiffsMessage")}>{row.indices.map((index) => messageItems[index])}</article>
				: <Fragment key={row.key}>{row.indices.map((index) => messageItems[index])}</Fragment>)}
			{waitingForAssistant && <WaitingReply turnId={activeTurnId} startedAt={runStartedAt} />}
		</div>
		{away && <button className={`back-bottom${unread ? " has-unread" : ""}`} aria-label={uiI18n.t("shellContent:scrollToBottom")} title={unread ? uiI18n.t("shellContent:newContentScrollToBottom") : uiI18n.t("shellContent:scrollToBottom")} onClick={scrollBottom}><Icon name="down" size={20} /><span className="sr-only">{unread ? uiI18n.t("shellContent:newContentScrollToBottom") : uiI18n.t("shellContent:scrollToBottom")}</span></button>}
		<span className="sr-only" role="status">{running ? uiI18n.t("shellContent:skiffIsGeneratingAResponse") : uiI18n.t("shellContent:responseReady")}</span>
		</div>
	);
}
