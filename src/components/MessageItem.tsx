import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { outcomeLabel } from "../chat/interactions";
import { Button } from "./ui";
import { SearchText } from "./SearchText";
import { memo, useMemo, type ReactNode } from "react";
import type { ChatMessage, ContentBlock } from "../chat/types";
import { splitAttachments } from "../chat/textAttachments";
import { shouldShowThinking } from "../chat/thinking";
import { turnReplyText } from "../chat/turns";
import { toolKind, type ToolRunItem } from "../chat/toolRuns";
import { Markdown } from "./Markdown";
import { ToolCallBlock } from "./ToolCallBlock";
import { ToolRun } from "./ToolRun";
import { TextAttachmentBlock } from "./TextAttachmentBlock";
import { CopyButton } from "./CopyButton";
import { TurnUsage } from "./TurnUsage";
import { ImagePreview } from "./ImagePreview";
import { ProcessDisclosure } from "./ProcessDisclosure";
import { TOOL_ICONS } from "./toolIcons";
import { processBlocks, type ProcessPresentation } from "../chat/turnProcess";
import { turnFileOps } from "../chat/turnResults";
import { TurnProcessGroup } from "./TurnProcessGroup";
import { ThinkingContent } from "./ThinkingContent";
import { ResultCards } from "./ResultCards";

/** Stable completion clock shown beside a user message. */
const formatMessageTime = (ts?: number): string | undefined => {
	if (!ts) return undefined;
	return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};
type Tool = Extract<ContentBlock, { kind: "tool" }>;
export const MessageItem = memo(function MessageItem({ runStartedAt, onEdit, onContinue, continuing, turnOutcome, searchQuery, message, processPresentation, processDuration, turnMessages, compact, running, superseded = false, turnRunning = false, turnHead, expandedGroups, onExpandedChange, isLast, readOnly = false }: {
	runStartedAt?: number;
	processPresentation?: ProcessPresentation;
	processDuration?: string;
	expandedGroups: ReadonlySet<string>; onExpandedChange: (id: string, expanded: boolean) => void;
	onEdit?: (message: ChatMessage) => void; onContinue?: () => void; continuing?: boolean; turnOutcome?: string;
	searchQuery?: string;
	turnMessages?: ChatMessage[]; readOnly?: boolean;
	turnRunning?: boolean;
	superseded?: boolean;
	message: ChatMessage; compact: boolean; running: boolean; turnHead: boolean; isLast: boolean;
}) {
	useTranslation("shellContent");
	const isUser = message.role === "user";
	const text = message.blocks.filter((b) => b.kind === "text").map((b) => b.text).join("\n\n");
	const rendered = processBlocks(message);
	const showTyping = message.streaming && !processPresentation;
	const renderProcess = (group: NonNullable<ProcessPresentation["head"]>) => <TurnProcessGroup key={group.id} group={group} startedAt={runStartedAt} durationLabel={processDuration} running={turnRunning} outcome={turnOutcome} expanded={expandedGroups.has(group.id)} onExpandedChange={onExpandedChange} />;
	const nodes = [];
	const attachments: ReactNode[] = [];
	for (let index = 0; index < rendered.length; index++) {
		const entry = rendered[index];
		const block = entry.block;
		const group = processPresentation?.groups.get(entry.key);
		if (group && block.kind !== "text") { nodes.push(renderProcess(group)); continue; }
		if (processPresentation?.hidden.has(entry.key)) continue;
		if (block.kind === "tool") {
			const group: ToolRunItem[] = [{ key: entry.key, block, result: entry.result }];
			while (rendered[index + 1]?.block.kind === "tool") {
				const next = rendered[++index];
				group.push({ key: next.key, block: next.block as Tool, result: next.result });
			}
			nodes.push(group.length > 1 ? <ToolRun key={entry.key} items={group} /> : <ToolCallBlock key={entry.key} tool={group[0].block} result={group[0].result} />);
		} else if (block.kind === "text") {
			if (!block.text.trim()) continue;
			const parsed = isUser ? splitAttachments(block.text) : undefined;
			if (parsed?.attachments.length) nodes.push(<div key={entry.key} className="text-with-attachments" data-reply-text={`${message.id}:${entry.key}`}>{parsed.text && <Markdown text={parsed.text} variant={isUser ? "user" : undefined} />}{parsed.attachments.map((attachment, i) => <TextAttachmentBlock key={i} attachment={attachment} />)}</div>);
			else nodes.push(<Markdown key={entry.key} replyKey={`${message.id}:${entry.key}`} text={block.text} streaming={message.streaming} variant={isUser ? "user" : undefined} />);
		}
		// Sent images read as attachments: small thumbnails above the text, click to zoom.
		else if (block.kind === "image") (isUser ? attachments : nodes).push(<ImagePreview key={entry.key} src={`data:${block.mimeType};base64,${block.data}`} />);
		else if (block.kind === "thinking") {
			// Keep Claude SDK thinking blocks after the turn; other harnesses hide short filler.
			if (!shouldShowThinking(block.text, !!message.streaming, message.provider === "claude")) continue;
			nodes.push(<ProcessDisclosure key={entry.key} className="thinking" icon="spark" label={<span>{uiI18n.t("shellMessages:reasoningChars", { count: block.text.trim().length })}</span>}><ThinkingContent text={block.text} /></ProcessDisclosure>);
		}
		else nodes.push(<ProcessDisclosure key={entry.key} className={`tool-result ${block.isError ? "err" : ""}`} icon={TOOL_ICONS[toolKind(block.name)]} label={uiI18n.t("shellContent:result")}>{block.isError && <div className="tool-output-heading">{uiI18n.t("workspaceContent:errorLabel")}</div>}<pre>{block.text}</pre></ProcessDisclosure>);
	}
	// Images ride above the text bubble like a chat attachment; an image-only
	// message keeps them inside so the bubble still holds its time and actions.
	const attachmentRow = attachments.length > 0 && nodes.length > 0;
	if (attachments.length && !attachmentRow) nodes.unshift(<div key="message-attachments" className="message-attachments">{attachments}</div>);
	// Keep action buttons in the DOM so keyboard users can reach earlier replies.
	const copyText = isUser ? text : turnMessages ? turnReplyText(turnMessages) : "";
	const canCopy = !!copyText.trim();
	const showActions = canCopy;
	const showOutcome = (!turnRunning || turnOutcome === "length") && turnOutcome !== "manual" && !!outcomeLabel(turnOutcome);
	const showContinue = turnHead && showOutcome && (turnOutcome === "length" || turnOutcome === "aborted") && !readOnly && !!onContinue;
	const head = processPresentation?.head;
	const showHeader = !isUser && (!!head || showContinue);
	const showUsage = !isUser && !turnRunning && !message.streaming && !(isLast && running) && !!turnMessages;
	// Structured file outcomes ride on the turn's tail message once the turn settles,
	// so cards never appear mid-stream ahead of the final body.
	const fileOps = useMemo(() => (turnMessages ? turnFileOps(turnMessages) : []), [turnMessages, uiI18n.resolvedLanguage]);
	const showCards = !!turnMessages && !turnRunning && !message.streaming && fileOps.length > 0;
	// Intermediate process-only messages vanish when the turn is collapsed.
	if (!nodes.length && !showHeader && !showUsage && !showTyping && !showActions && !showCards && !searchQuery) return null;
	const metadataOnly = !nodes.length && !showHeader && !showTyping && !showCards;
	const showTime = message.timestamp !== undefined && !showUsage && (isUser || !!turnMessages);
	const MessageTag = isUser ? "article" : "div";
	return <MessageTag data-message-id={message.id} data-search-hit={searchQuery ? "true" : undefined} className={`msg ${isUser ? "user" : "assistant"}${compact ? " compact" : ""}${metadataOnly ? " metadata-only" : ""}${searchQuery ? " search-message-hit" : ""}`} aria-label={isUser ? uiI18n.t("shellContent:yourMessage") : undefined}>
		{isUser && attachmentRow && <div className="message-attachments">{attachments}</div>}
		<div className={isUser ? "message-bubble" : "message-segment"}>
		{searchQuery && <details open className="search-source"><summary>{uiI18n.t("shellContent:originalSearchMatch")}</summary><pre><SearchText text={text} query={searchQuery} /></pre></details>}
			{!metadataOnly && <div className="msg-body">
				{isUser && message.turnResult === "manual" && <span className="turn-outcome manual">{uiI18n.t("shellContent:stoppedManually")}{onContinue && <Button disabled={continuing} onClick={onContinue}>{uiI18n.t("shellContent:continue")}</Button>}</span>}
				{showHeader && <div className="turn-header">
					{processPresentation?.head && renderProcess(processPresentation.head)}
					{showContinue && <Button disabled={continuing} onClick={onContinue}>{uiI18n.t("shellContent:continue")}</Button>}
				</div>}
				{superseded && nodes.length > 0 ? <ProcessDisclosure className="retry-superseded" icon="wifi" label={uiI18n.t("shellContent:interruptedResponseRegenerated")} expanded={searchQuery ? true : undefined}>{nodes}</ProcessDisclosure> : !nodes.length && showTyping ? <span className="typing">{uiI18n.t("shellContent:thinking")}</span> : nodes}
			</div>}
			{showCards && <ResultCards ops={fileOps} />}
		{(showActions || showUsage || showTime) && <div className={`message-actions${showUsage ? " with-usage" : ""}${!isUser && !isLast ? " is-historical" : ""}`}>
			{(showActions || (isUser && showTime)) && <div className="message-buttons">
				{canCopy && <CopyButton text={copyText} label={uiI18n.t("shellContent:copyMessage")} iconOnly />}
				{isUser && showTime && <time className="msg-time" dateTime={new Date(message.timestamp!).toISOString()}>{formatMessageTime(message.timestamp)}</time>}
			</div>}
			{!readOnly && isUser && <Button className="edit-message-btn sr-only" disabled={!onEdit || running} onClick={() => onEdit?.(message)}>{uiI18n.t("shellContent:editAndResend")}</Button>}
			{showUsage && <TurnUsage message={[...(turnMessages ?? [])].reverse().find((entry) => entry.role === "assistant") ?? message} messages={turnMessages} />}
			{!isUser && showTime && <time className="msg-time" dateTime={new Date(message.timestamp!).toISOString()} title={new Date(message.timestamp!).toLocaleString()}>{formatMessageTime(message.timestamp)}</time>}
		</div>}
		</div>
	</MessageTag>;
});
