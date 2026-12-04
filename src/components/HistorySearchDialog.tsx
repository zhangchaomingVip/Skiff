import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useRef } from "react";
import type { HistoryMessage } from "../chat/historySearch";
import { Button, Dialog } from "./ui";
import { SearchText } from "./SearchText";

export function HistorySearchDialog({ title, messages, index, query, onClose }: { title: string; messages: HistoryMessage[]; index: number; query: string; onClose: () => void }) {
	useTranslation("shellContent");
	const target = useRef<HTMLElement>(null);
	useEffect(() => { target.current?.scrollIntoView({ block: "center" }); }, [index]);
	return <Dialog aria-label={uiI18n.t("shellContent:readonlyHistory")} className="history-search-dialog" onClose={onClose}>
		<header className="history-search-heading"><h2>{title}</h2><Button variant="ghost" onClick={onClose}>{uiI18n.t("shellContent:closeHistory")}</Button></header><p>{uiI18n.t("shellContent:readonlyHistoryViewingItDoesNotChangeTheCurrent")}</p>
		<div className="history-search-messages">{messages.map((message, row) => <article ref={row === index ? target : undefined} className={row === index ? "search-message-hit" : ""} key={row}>
			<strong>{message.role === "user" ? uiI18n.t("shellContent:you") : "Skiff"}</strong><pre><SearchText text={message.text} query={row === index ? query : ""} /></pre>
		</article>)}</div>
	</Dialog>;
}
