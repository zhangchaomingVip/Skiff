import { conversationLabel } from "../chat/conversationDisplay";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useMemo, useState } from "react";
import type { Conversation, Project } from "../chat/workspace";
import { isArchived } from "../chat/workspace";
import { ArchivePreviewDialog } from "./ArchivePreviewDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { Button, Input } from "./ui";

const archiveTime = (timestamp: number) => new Date(timestamp).toLocaleString(uiI18n.language, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function ArchivedSessions({ chats, projects, busy, canClose, onRestore, onDelete }: {
	chats: Conversation[];
	projects: Project[];
	busy: boolean;
	canClose?: (id: string) => boolean;
	onRestore: (id: string) => void;
	onDelete: (id: string) => void;
}) {
	useTranslation("shellContent");
	const [query, setQuery] = useState("");
	const [preview, setPreview] = useState<Conversation>();
	const [deleting, setDeleting] = useState<Conversation>();
	const projectNames = useMemo(() => new Map(projects.map((project) => [project.id, project.name])), [projects]);
	const archived = useMemo(() => chats.filter(isArchived).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0)), [chats]);
	const filtered = useMemo(() => {
		const text = query.trim().toLocaleLowerCase();
		return archived.filter((chat) => !text || conversationLabel(chat).toLocaleLowerCase().includes(text) || projectNames.get(chat.projectId)?.toLocaleLowerCase().includes(text));
	}, [archived, projectNames, query, uiI18n.resolvedLanguage]);
	const remove = () => {
		if (!deleting || busy || canClose?.(deleting.id) === false) return;
		onDelete(deleting.id);
		if (preview?.id === deleting.id) setPreview(undefined);
		setDeleting(undefined);
	};

	return <section aria-label={uiI18n.t("shellContent:archivedChatContent")} className="archive-sessions">
		<div className="archive-search"><Icon name="search" size={14} /><Input aria-label={uiI18n.t("shellContent:searchArchivedChatsAndProjects")} placeholder={uiI18n.t("shellContent:searchTitlesOrProjects")} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
		<div className="archive-session-list" aria-label={uiI18n.t("shellContent:archivedChatList")}>
			{filtered.map((chat) => <article className="archive-session-row" key={chat.id}>
				<button type="button" className="archive-session-open" onClick={() => setPreview(chat)} title={conversationLabel(chat)}>
					<strong>{conversationLabel(chat)}</strong>
					<span>{projectNames.get(chat.projectId) ?? uiI18n.t("shellContent:unknownProject")}</span>
					<time dateTime={new Date(chat.archivedAt ?? 0).toISOString()}>{archiveTime(chat.archivedAt ?? 0)}</time>
				</button>
				<div className="archive-session-actions">
					<Button type="button" size="compact" variant="ghost" disabled={busy} onClick={() => setPreview(chat)}><Icon name="eye" size={14} />{uiI18n.t("shellContent:view")}</Button>
					<Button type="button" size="compact" variant="ghost" disabled={busy || canClose?.(chat.id) === false} title={canClose?.(chat.id) === false ? uiI18n.t("shellContent:chatIsRunningOrAwaitingConfirmation") : undefined} onClick={() => onRestore(chat.id)}><Icon name="refresh" size={14} />{uiI18n.t("shellContent:restore")}</Button>
					<Button type="button" size="compact" variant="ghost" disabled={busy || canClose?.(chat.id) === false} aria-label={uiI18n.t("shellMessages:deleteArchive", { name: conversationLabel(chat) })} title={canClose?.(chat.id) === false ? uiI18n.t("shellContent:chatIsRunningOrAwaitingConfirmation") : uiI18n.t("shellContent:deleteIndexEntry")} onClick={() => setDeleting(chat)}><Icon name="trash" size={14} /></Button>
				</div>
			</article>)}
			{!filtered.length && <p className="archive-empty-list">{query ? uiI18n.t("shellContent:noMatchingArchivedChats") : uiI18n.t("shellContent:noArchivedChats")}</p>}
		</div>
		{deleting && <ConfirmDialog title={uiI18n.t("shellContent:deleteArchiveEntry")} description={uiI18n.t("shellMessages:deleteArchiveDescription", { name: conversationLabel(deleting) })} onConfirm={remove} onClose={() => setDeleting(undefined)} />}
		{preview && <ArchivePreviewDialog chat={preview} project={projects.find((project) => project.id === preview.projectId)} busy={busy || canClose?.(preview.id) === false} onRestore={() => onRestore(preview.id)} onDelete={() => setDeleting(preview)} onClose={() => setPreview(undefined)} />}
	</section>;
}
