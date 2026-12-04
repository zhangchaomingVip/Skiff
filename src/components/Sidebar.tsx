import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Button, Dialog, Input, IconButton } from "./ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { isHarnessLocked, type Conversation, type Project } from "../chat/workspace";
import { Icon } from "./Icon";
import { HarnessMark } from "./HarnessIcon";
import { calendarGroup, conversationLabel, conversationTime, conversationTooltip } from "../chat/conversationDisplay";
import { statusLabel, statusSymbols, type ConversationStatus } from "../chat/sessionStatus";
import type { MessageLocation, SearchProgress } from "../chat/historySearch";
import { SearchText } from "./SearchText";
import { ConfirmDialog } from "./ConfirmDialog";
import { ProjectRemoveDialog } from "./ProjectRemoveDialog";
import { isMacPlatform } from "./settingsNavigation";


const highlight = (text: string, query: string) => {
	const q = query.trim().toLowerCase();
	const index = q ? text.toLowerCase().indexOf(q) : -1;
	if (index < 0) return text;
	return <>{text.slice(0, index)}<mark className="chat-highlight">{text.slice(index, index + q.length)}</mark>{text.slice(index + q.length)}</>;
};

const readOrder = (): string[] => { try { const value = JSON.parse(localStorage.getItem("skiff.sidebar.order") ?? "[]"); return Array.isArray(value) ? value.filter((id) => typeof id === "string") : []; } catch { return []; } };

/** How many of a project's chats the sidebar previews before offering more. */
const CHAT_PREVIEW_LIMIT = 5;

/** Count only peers rendered in the same list, not hidden history or other groups. */
const duplicateChatTitles = (list: readonly Conversation[]) => {
	const counts = new Map<string, number>();
	for (const chat of list) counts.set(conversationLabel(chat), (counts.get(conversationLabel(chat)) ?? 0) + 1);
	return new Set(list.filter((chat) => (counts.get(conversationLabel(chat)) ?? 0) > 1).map((chat) => chat.id));
};

export function SidebarCollapse({ open, id, children }: { open: boolean; id?: string; children: () => ReactNode }) {
	useTranslation("shellContent");
	const [retained, setRetained] = useState(open);
	const container = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (open) { setRetained(true); return; }
		if (!retained || !container.current) return;
		// Reduced motion has no transitionend. A fallback also handles an
		// interrupted transition or an ancestor being hidden during closing.
		const style = getComputedStyle(container.current);
		const milliseconds = (value: string) => parseFloat(value) * (value.trim().endsWith("ms") ? 1 : 1000);
		const durations = style.transitionDuration.split(",").map(milliseconds);
		const delays = style.transitionDelay.split(",").map(milliseconds);
		const duration = Math.max(...durations.map((value, index) => value + (delays[index % delays.length] ?? 0)));
		if (!duration) { setRetained(false); return; }
		const timer = window.setTimeout(() => setRetained(false), duration + 50);
		return () => window.clearTimeout(timer);
	}, [open, retained]);
	return <div ref={container} id={id} className={`sidebar-collapse ${open ? "expanded" : ""}`} aria-hidden={!open} {...(!open ? { inert: "" } : {})} onTransitionEnd={(event) => {
		if (!open && event.target === event.currentTarget && event.propertyName === "grid-template-rows") setRetained(false);
	}}>
		<div className="sidebar-collapse-content">{(open || retained) && children()}</div>
	</div>;
}

export function Sidebar({ projects, chats, activeId, selectedProjectId, disabled, navigationDisabled = disabled, runningIds, statuses, searchProgress, searchQuery, onSearch, onSearchMatch, canCloseChat, connected, onNewChat, onSelectChat, onSelectProject, onAddProject, onRenameChat, onRenameProject, onDeleteChat, onHideProject, onPurgeProject, onArchiveChat, onPurgeChat, onTogglePinChat }: {
	projects: Project[];
	chats: Conversation[];
	activeId?: string;
	/** Set by a project click and cleared by any chat selection, so a chat never highlights its project. */
	selectedProjectId?: string;
	disabled: boolean;
	navigationDisabled?: boolean;
	runningIds?: ReadonlySet<string>;
	statuses?: ReadonlyMap<string, ConversationStatus>;
	searchProgress?: SearchProgress;
	searchQuery?: string;
	onSearch?: (query: string) => void;
	onSearchMatch?: (location: MessageLocation) => void;
	canCloseChat?: (id: string) => boolean;
	connected: boolean;
	onNewChat: () => void;
	onSelectChat: (id: string) => void;
	onSelectProject: (id: string) => void;
	onAddProject: () => void;
	onRenameChat: (id: string, title: string) => void;
	onRenameProject: (id: string, name: string) => void;
	onDeleteChat: (id: string) => void | Promise<void>;
	/** Collapses the project but keeps its chats, drafts and session references. */
	onHideProject: (id: string) => void;
	/** Removes the project, its chats and their pi session files. Irreversible. */
	onPurgeProject: (id: string) => void;
	onArchiveChat: (id: string) => void | Promise<void>;
	/** Irreversible: removes the pi session file, not just the sidebar entry. */
	onPurgeChat?: (id: string) => void;
	onTogglePinChat: (id: string, pinned: boolean) => void;
}) {
	useTranslation("shellContent");
	const projectsListId = useId();
	const [projectsExpanded, setProjectsExpanded] = useState(() => { try { return localStorage.getItem("skiff.sidebar.projects-expanded") !== "false"; } catch { return true; } });
	useEffect(() => { try { localStorage.setItem("skiff.sidebar.projects-expanded", String(projectsExpanded)); } catch { /* Optional layout preference. */ } }, [projectsExpanded]);
	const [collapsed, setCollapsed] = useState<Set<string>>(() => { try { const ids = JSON.parse(localStorage.getItem("skiff.sidebar.collapsed") ?? "[]"); return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : []); } catch { return new Set(); } });
	useEffect(() => { try { localStorage.setItem("skiff.sidebar.collapsed", JSON.stringify([...collapsed])); } catch { /* Optional layout preference. */ } }, [collapsed]);
	// Per-project preview window: 5 chats at a time, 收起 resets it to the first page.
	const [chatLimits, setChatLimits] = useState<Map<string, number>>(new Map());
	const [chatSelection, setChatSelection] = useState<{ id: string; scope: string }>();
	const [recentExpanded, setRecentExpanded] = useState(() => { try { return localStorage.getItem("skiff.sidebar.recent-expanded") !== "false"; } catch { return true; } });
	useEffect(() => { try { localStorage.setItem("skiff.sidebar.recent-expanded", String(recentExpanded)); } catch { /* Optional layout preference. */ } }, [recentExpanded]);
	const recentListId = useId();
	const [resultLimit, setResultLimit] = useState(200);
	const [searchOpen, setSearchOpen] = useState(!!searchQuery?.trim());
	const [order, setOrder] = useState<string[]>(readOrder);
	useEffect(() => { try { localStorage.setItem("skiff.sidebar.order", JSON.stringify(order)); } catch { /* Optional layout preference. */ } }, [order]);
	const [localSearch, setLocalSearch] = useState("");
	const search = searchQuery ?? localSearch;
	const setSearch = (value: string) => { setLocalSearch(value); onSearch?.(value); setResultLimit(200); };
	const [editing, setEditing] = useState<{ id: string; kind: "chat" | "project"; text: string; scope?: string }>();
	const [deleting, setDeleting] = useState<{ id: string; kind: "chat" | "purge"; name: string; hasFile?: boolean; nativeEngine?: string }>();
	const [removingProject, setRemovingProject] = useState<{ id: string; name: string; chatCount: number; sessionCount: number }>();
	const [selecting, setSelecting] = useState(false);
	const [bulkIds, setBulkIds] = useState<Set<string>>(() => new Set());
	const [bulkDeleting, setBulkDeleting] = useState(false);
	const [menu, setMenu] = useState<
		| { x: number; y: number; kind: "chat"; chatId: string; scope: string }
		| { x: number; y: number; kind: "project"; projectId: string }
	>();
	const [dragId, setDragId] = useState<string>();
	const [dropTarget, setDropTarget] = useState<{ id: string; before: boolean; scope: string }>();
	const skipBlur = useRef(false);
	const scrollRef = useRef<HTMLDivElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);

	const closeMenu = () => setMenu(undefined);
	useEffect(() => {
		if (!menu) return;
		const onPointerDown = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) closeMenu(); };
		const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeMenu(); };
		window.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("resize", closeMenu);
		return () => { window.removeEventListener("pointerdown", onPointerDown); window.removeEventListener("keydown", onKeyDown); window.removeEventListener("resize", closeMenu); };
	}, [menu]);

	const exitBulkSelection = () => { setSelecting(false); setBulkIds(new Set()); setBulkDeleting(false); };
	const toggleBulk = (id: string) => setBulkIds((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
	const projectBulkState = (projectId: string) => {
		const ids = chats.filter((chat) => chat.projectId === projectId).map((chat) => chat.id);
		const selected = ids.filter((id) => bulkIds.has(id)).length;
		return { ids, all: ids.length > 0 && selected === ids.length, some: selected > 0 && selected < ids.length };
	};
	const toggleProjectBulk = (projectId: string) => setBulkIds((previous) => {
		const ids = chats.filter((chat) => chat.projectId === projectId).map((chat) => chat.id);
		const next = new Set(previous);
		const allSelected = ids.length > 0 && ids.every((id) => next.has(id));
		for (const id of ids) { if (allSelected) next.delete(id); else next.add(id); }
		return next;
	});
	// Selection is global by chat id: a chat checked under its project stays
	// checked in 最近 and search results, and disappears from the set when deleted.
	useEffect(() => {
		setBulkIds((previous) => {
			const next = new Set([...previous].filter((id) => chats.some((chat) => chat.id === id)));
			return next.size === previous.size ? previous : next;
		});
		if (!chats.length) setSelecting(false);
	}, [chats]);
	useEffect(() => {
		if (!selecting) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			event.preventDefault();
			exitBulkSelection();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [selecting]);

	// Edge fades hint that the list continues above or below the viewport.
	const updateScrollFades = () => {
		const el = scrollRef.current;
		if (!el) return;
		el.classList.toggle("faded-top", el.scrollTop > 0);
		el.classList.toggle("faded-bottom", el.scrollTop + el.clientHeight < el.scrollHeight - 1);
	};
	useEffect(() => { updateScrollFades(); });

	const commitRename = () => {
		if (!editing) return;
		if (editing.kind === "chat") onRenameChat(editing.id, editing.text);
		else onRenameProject(editing.id, editing.text);
		setEditing(undefined);
	};
	const startEdit = (next: { id: string; kind: "chat" | "project"; text: string; scope?: string }) => { skipBlur.current = false; setEditing(next); };
	const cancelRename = () => { skipBlur.current = true; setEditing(undefined); };
	const renameInput = () => editing && <Input className="rename-input" autoFocus aria-label={uiI18n.t("shellContent:newName")} value={editing.text} onChange={(event) => setEditing({ ...editing, text: event.target.value })} onBlur={() => { if (skipBlur.current) { skipBlur.current = false; return; } commitRename(); }} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancelRename(); } if (event.key === "Enter") { event.preventDefault(); commitRename(); } }} />;

	const sortedChats = useMemo(() => {
		const rank = new Map(order.map((id, index) => [id, index]));
		return [...chats].sort((a, b) => {
			if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
			const aRank = rank.get(a.id);
			const bRank = rank.get(b.id);
			if (aRank !== undefined && bRank !== undefined && aRank !== bRank) return aRank - bRank;
			if (aRank !== undefined) return -1;
			if (bRank !== undefined) return 1;
			return b.updatedAt - a.updatedAt;
		});
	}, [chats, order]);
	const projectHistory = useMemo(() => {
		const projectNames = new Map(projects.map((project) => [project.id, project.name.toLowerCase()]));
		const histories = new Map<string, Conversation[]>();
		const recent: Conversation[] = [];
		const query = search.toLowerCase();
		for (const chat of sortedChats) {
			if ((!chat.hasMessages && !chat.hasDraft && chat.id !== activeId) || (query && !conversationLabel(chat).toLowerCase().includes(query) && !projectNames.get(chat.projectId)?.includes(query))) continue;
			recent.push(chat);
			const bucket = histories.get(chat.projectId);
			if (bucket) bucket.push(chat);
			else histories.set(chat.projectId, [chat]);
		}
		return { histories, recent };
	}, [sortedChats, projects, search, activeId, uiI18n.resolvedLanguage]);

	// A chat opened from 最近 or search can sit past the preview window; grow its
	// project's page until the selection is visible instead of leaving it hidden.
	useEffect(() => {
		if (!activeId) return;
		const projectId = chats.find((chat) => chat.id === activeId)?.projectId;
		if (!projectId) return;
		const list = projectHistory.histories.get(projectId) ?? [];
		const index = list.findIndex((chat) => chat.id === activeId);
		if (index < 0) return;
		const needed = Math.min(list.length, Math.ceil((index + 1) / CHAT_PREVIEW_LIMIT) * CHAT_PREVIEW_LIMIT);
		setChatLimits((previous) => {
			if ((previous.get(projectId) ?? CHAT_PREVIEW_LIMIT) >= needed) return previous;
			return new Map(previous).set(projectId, needed);
		});
	}, [activeId, chats, projectHistory]);

	const menuPoint = (event: ReactMouseEvent) => ({ x: Math.min(event.clientX, window.innerWidth - 170), y: Math.min(event.clientY, window.innerHeight - 264) });
	const openChatMenu = (event: ReactMouseEvent, chat: Conversation, scope: string) => {
		if (navigationDisabled) return;
		event.preventDefault();
		setMenu({ ...menuPoint(event), kind: "chat", chatId: chat.id, scope });
	};
	// Project actions live in the context menu so the row stays quiet on hover.
	const openProjectMenu = (event: ReactMouseEvent, project: Project) => {
		if (navigationDisabled) return;
		event.preventDefault();
		setMenu({ ...menuPoint(event), kind: "project", projectId: project.id });
	};
	const removeProject = (project: Project) => {
		const projectChats = chats.filter((chat) => chat.projectId === project.id);
		setRemovingProject({ id: project.id, name: project.name, chatCount: projectChats.length, sessionCount: projectChats.filter((chat) => chat.hasMessages && chat.sessionFile).length });
	};

	const handleDrop = (list: Conversation[], targetId: string, before: boolean) => {
		const source = dragId;
		setDragId(undefined);
		setDropTarget(undefined);
		if (!source || source === targetId) return;
		const rest = list.map((chat) => chat.id).filter((id) => id !== source);
		const position = rest.indexOf(targetId);
		if (position < 0) return;
		rest.splice(before ? position : position + 1, 0, source);
		setOrder((previous) => [...rest, ...previous.filter((id) => !rest.includes(id))]);
	};

	const bulkCount = bulkIds.size;
	const bulkAll = bulkCount > 0 && bulkCount >= chats.length;
	const bulkBlocked = [...bulkIds].some((id) => canCloseChat?.(id) === false);
	const bulkHint = bulkBlocked ? uiI18n.t("shellContent:bulkActionsAreUnavailableWhileAChatIsRunning") : undefined;
	const bulkActionsDisabled = disabled || !bulkCount || bulkBlocked;
	const bulkArchive = async () => { for (const id of bulkIds) await onArchiveChat(id); exitBulkSelection(); };
	const bulkRemove = async () => { for (const id of bulkIds) await onDeleteChat(id); exitBulkSelection(); };
	// Purging awaits each file removal; a failed chat is reported through the
	// workspace alert like the single-chat flow while the loop moves on.
	const bulkPurge = async () => { for (const id of bulkIds) await onPurgeChat?.(id); exitBulkSelection(); };

	/** Cross-project quick access stays independent of project expansion. */
	const recentChats = useMemo(() => [...chats].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40), [chats]);
	const recentDuplicateTitles = useMemo(() => duplicateChatTitles(recentChats), [recentChats, uiI18n.resolvedLanguage]);
	const activeChat = chats.find((chat) => chat.id === activeId);
	const activeProjectHistory = activeChat ? projectHistory.histories.get(activeChat.projectId) ?? [] : [];
	const activeProjectIndex = activeProjectHistory.findIndex((chat) => chat.id === activeId);
	const projectRowVisible = !!activeChat && projectsExpanded && !collapsed.has(activeChat.projectId) && projects.some((project) => project.id === activeChat.projectId) && activeProjectIndex >= 0 && activeProjectIndex < (chatLimits.get(activeChat.projectId) ?? CHAT_PREVIEW_LIMIT);
	const recentRowVisible = recentExpanded && recentChats.some((chat) => chat.id === activeId);
	// Keep one current occurrence, preferring the clicked entry while it is visible.
	const selectedChatScope = search.trim() ? activeChat?.projectId
		: chatSelection?.id === activeId && chatSelection?.scope === "recent" && recentRowVisible ? "recent"
			: projectRowVisible ? activeChat?.projectId : recentRowVisible ? "recent" : undefined;
	const selectChatRow = (id: string, scope: string) => {
		setChatSelection({ id, scope });
		onSelectChat(id);
	};
	const renderChatRow = (chat: Conversation, list: Conversation[], scope = chat.projectId, duplicateTitles?: ReadonlySet<string>) => {
		const selected = chat.id === activeId && scope === selectedChatScope;
		const status = statuses?.get(chat.id) ?? (runningIds?.has(chat.id) ? "running" : "idle");
		const checked = selecting && bulkIds.has(chat.id);
		const showDrop = !selecting && !!dragId && dragId !== chat.id && dropTarget?.id === chat.id && dropTarget.scope === scope;
		return <div key={chat.id} className={`chat-row ${selected ? "selected" : ""} ${checked ? "checked" : ""} ${showDrop ? (dropTarget.before ? "drop-above" : "drop-below") : ""}`} draggable={!disabled && !search && editing?.id !== chat.id && !selecting} onDragStart={(event) => { setDragId(chat.id); event.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => { setDragId(undefined); setDropTarget(undefined); }} onDragOver={(event) => { if (!dragId || dragId === chat.id) return; const source = list.find((item) => item.id === dragId); if (!source || !!source.pinned !== !!chat.pinned) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; const rect = event.currentTarget.getBoundingClientRect(); setDropTarget({ id: chat.id, before: event.clientY < rect.top + rect.height / 2, scope }); }} onDrop={(event) => { event.preventDefault(); handleDrop(list, chat.id, event.clientY < event.currentTarget.getBoundingClientRect().top + event.currentTarget.getBoundingClientRect().height / 2); }} onContextMenu={selecting ? undefined : (event) => openChatMenu(event, chat, scope)}>
			{selecting && <button type="button" className="chat-check" role="checkbox" aria-checked={checked} aria-label={uiI18n.t(checked ? "shellMessages:deselectChat" : "shellMessages:selectChat", { name: conversationLabel(chat) })} disabled={disabled} onClick={() => toggleBulk(chat.id)}>{checked && <Icon name="check" size={16} />}</button>}
			{editing?.id === chat.id && editing.scope === scope ? renameInput() : <button className="chat-link" disabled={navigationDisabled} aria-pressed={selecting ? checked : undefined} onClick={() => { if (selecting) toggleBulk(chat.id); else selectChatRow(chat.id, scope); }} title={selecting ? undefined : conversationTooltip(chat)} aria-current={selected ? "page" : undefined}>
				<HarnessMark engine={chat.engine ?? "pi"} pending={!isHarnessLocked(chat)} label size={14} /><span className="chat-title">{highlight(conversationLabel(chat), search)}</span>
				{status !== "idle" && <span className={`session-status ${status}`} role="status" aria-label={statusLabel(status)} title={statusLabel(status)}>{status === "running" ? <span className="session-spinner" aria-hidden="true" /> : statusSymbols[status]}</span>}
				{chat.hasDraft && <span className="chat-draft">{uiI18n.t("shellContent:draft")}</span>}
				{!search && duplicateTitles?.has(chat.id) && <time className="chat-disambiguator" dateTime={new Date(chat.createdAt ?? chat.updatedAt).toISOString()}>{conversationTime(chat)}</time>}
				{!!search && <time dateTime={new Date(chat.updatedAt).toISOString()}>{calendarGroup(chat.updatedAt)}</time>}
				{chat.pinned && !selecting && <span className="chat-pinned" role="img" aria-label={uiI18n.t("shellContent:pinned")} title={uiI18n.t("shellContent:pinned")}><Icon name="pin" size={13} /></span>}
			</button>}
			{!selecting && <div className="sidebar-row-actions">
				<IconButton size="compact"  disabled={disabled} aria-label={uiI18n.t(chat.pinned ? "shellMessages:unpinChat" : "shellMessages:pinChat", { name: conversationLabel(chat) })} title={chat.pinned ? uiI18n.t("shellContent:unpin") : uiI18n.t("shellContent:pinToTop")} onClick={() => onTogglePinChat(chat.id, !chat.pinned)}><Icon name="pin" size={13} /></IconButton>
				<IconButton size="compact" disabled={disabled || canCloseChat?.(chat.id) === false} aria-label={uiI18n.t("shellMessages:archiveChat", { name: conversationLabel(chat) })} title={uiI18n.t("shellContent:archiveChat")} onClick={() => onArchiveChat(chat.id)}><Icon name="archive" size={13} /></IconButton>
			</div>}
		</div>;
	};

	const menuChat = menu?.kind === "chat" ? chats.find((chat) => chat.id === menu.chatId) : undefined;
	const menuProject = menu?.kind === "project" ? projects.find((project) => project.id === menu.projectId) : undefined;
	const visibleProjects = useMemo(() => projects.filter((project) => project.name.toLowerCase().includes(search.toLowerCase()) || chats.some((chat) => chat.projectId === project.id && conversationLabel(chat).toLowerCase().includes(search.toLowerCase()))), [projects, chats, search]);
	return (
		<aside className="sidebar" aria-label={uiI18n.t("shellContent:projectsAndChats")} data-connected={connected}>
			{deleting && <ConfirmDialog title={deleting.kind === "purge" ? uiI18n.t("shellContent:permanentlyDeleteChat") : uiI18n.t("shellContent:deleteChat")} description={deleting.kind === "purge" ? uiI18n.t("shellMessages:purgeChat", { name: deleting.name, detail: deleting.nativeEngine ? uiI18n.t("shellMessages:nativeHistory", { engine: deleting.nativeEngine }) : deleting.hasFile ? uiI18n.t("shellContent:theConversationFileWillBePermanentlyDeletedFromThe") : uiI18n.t("shellContent:thisChatHasNoSessionFileOnlyItsSidebar") }) : uiI18n.t("shellMessages:removeChat", { name: deleting.name })} onConfirm={() => { if (deleting.kind === "purge") void onPurgeChat?.(deleting.id); else onDeleteChat(deleting.id); }} onClose={() => setDeleting(undefined)} />}
			{removingProject && <ProjectRemoveDialog name={removingProject.name} chatCount={removingProject.chatCount} sessionCount={removingProject.sessionCount} onHide={() => onHideProject(removingProject.id)} onPurge={() => void onPurgeProject(removingProject.id)} onClose={() => setRemovingProject(undefined)} />}
			{bulkDeleting && <Dialog className="project-dialog" aria-label={uiI18n.t("shellContent:deleteSelectedChats")} onClose={() => setBulkDeleting(false)}>
				<div className="dialog-heading"><h2>{uiI18n.t("shellMessages:deleteChats", { count: bulkCount })}</h2><IconButton aria-label={uiI18n.t("shellContent:closeBulkDeletionConfirmation")} onClick={() => setBulkDeleting(false)}><Icon name="close" /></IconButton></div>
				<p>{uiI18n.t("shellContent:removeFromSidebarDeletesTheIndexAndDedicatedBrowser")}</p>
				<div className="dialog-actions">
					<Button aria-label={uiI18n.t("shellContent:cancelBulkDeletion")} onClick={() => setBulkDeleting(false)}>{uiI18n.t("shellContent:cancel")}</Button>
					<Button disabled={bulkActionsDisabled} title={bulkHint} aria-label={uiI18n.t("shellContent:removeSelectedChatsFromSidebar")} onClick={() => { setBulkDeleting(false); bulkRemove(); }}>{uiI18n.t("shellContent:removeFromSidebar")}</Button>
					<Button variant="danger" disabled={bulkActionsDisabled} title={bulkHint} aria-label={uiI18n.t("shellContent:permanentlyDeleteSelectedChats")} onClick={() => { setBulkDeleting(false); void bulkPurge(); }}>{uiI18n.t("shellContent:permanentlyDelete")}</Button>
				</div>
			</Dialog>}
			<div className="sidebar-header">
				<h1 className="sidebar-brand">Skiff</h1>
				<span className="sidebar-notifications" role="img" aria-label={uiI18n.t("shellContent:message")} title={uiI18n.t("shellContent:message")}><Icon name="bell" size={16} /></span>
				<IconButton size="compact" className="sidebar-search-toggle" onClick={() => setSearchOpen((open) => !open)} aria-label={uiI18n.t("shellContent:searchProjectsAndChats")} aria-expanded={searchOpen} title={uiI18n.t("shellContent:searchProjectsAndChats")}><Icon name="search" size={16} /></IconButton>
			</div>
			<button className="new-chat" onClick={onNewChat} disabled={!projects.length}><Icon name="squarePen" size={16} /><span>{uiI18n.t("shellContent:newChat")}</span><span className="shortcut">{isMacPlatform() ? "Cmd+N" : "Ctrl+N"}</span></button>
			{searchOpen && <div className="sidebar-search"><Icon name="search" size={14} /><Input autoFocus aria-label={uiI18n.t("shellContent:searchProjectsAndChats")} placeholder={uiI18n.t("shellContent:searchProjectsAndChats")} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setSearch(""); setSearchOpen(false); } }} /><IconButton size="compact"  onClick={() => { setSearch(""); setSearchOpen(false); }} aria-label={uiI18n.t("shellContent:closeSearch")} title={uiI18n.t("shellContent:closeSearch")}><Icon name="close" size={13} /></IconButton></div>}
			<div className="sidebar-scroll" ref={scrollRef} onScroll={updateScrollFades} onTransitionEnd={updateScrollFades}>
				{!!search.trim() && <section className="sidebar-search-results" aria-label={uiI18n.t("shellContent:chatSearchResults")}><h2>{uiI18n.t("shellContent:titleMatches")}</h2>{projectHistory.recent.length ? projectHistory.recent.map((chat) => renderChatRow(chat, projectHistory.recent)) : <p>{uiI18n.t("shellContent:noTitleMatches")}</p>}<h2>{uiI18n.t("shellContent:contentMatches")}</h2><p role="status">{searchProgress?.loading ? uiI18n.t("shellMessages:searching", { scanned: searchProgress.scanned, total: searchProgress.total }) : searchProgress ? uiI18n.t("shellMessages:searched", { scanned: searchProgress.scanned, total: searchProgress.total, count: searchProgress.matches.length }) : uiI18n.t("shellContent:waitingToSearch")}{!!searchProgress?.failures.length && uiI18n.t("shellMessages:searchFailures", { count: searchProgress.failures.length })}</p>{searchProgress?.matches.slice(0, resultLimit).map((match, index) => { const chat = chats.find((item) => item.id === match.location.chatId); return chat && <button className="body-search-match" key={`${match.location.chatId}:${index}`} disabled={navigationDisabled} onClick={() => onSearchMatch?.(match.location)}><strong>{conversationLabel(chat)}</strong><span><SearchText text={match.snippet} query={search} /></span></button>; })}{searchProgress && searchProgress.matches.length > resultLimit && <button className="body-search-match" onClick={() => setResultLimit((value) => value + 200)}>{uiI18n.t("shellMessages:moreMatches", { count: searchProgress.matches.length })}</button>}{searchProgress && !searchProgress.loading && !searchProgress.matches.length && <p>{uiI18n.t("shellContent:noContentMatches")}</p>}</section>}
				{!search.trim() && <><div className="section-label"><button type="button" className="section-name" onClick={() => setProjectsExpanded((expanded) => !expanded)} aria-expanded={projectsExpanded} aria-controls={projectsListId} title={projectsExpanded ? uiI18n.t("shellContent:collapseProjects") : uiI18n.t("shellContent:expandProjects")}>{uiI18n.t("shellContent:projects")}<span className={`section-toggle ${projectsExpanded ? "expanded" : ""}`}><Icon name="chevron" size={13} /></span></button><div className="section-actions"><IconButton size="compact"  onClick={() => { if (selecting) exitBulkSelection(); else { setSelecting(true); setBulkIds(new Set()); } }} disabled={disabled || !chats.length} aria-label={uiI18n.t("shellContent:selectMultipleChats")} aria-pressed={selecting} title={uiI18n.t("shellContent:selectMultipleChats")}><Icon name="checkbox" size={16} /></IconButton><IconButton size="compact"  onClick={onAddProject} disabled={disabled} aria-label={uiI18n.t("shellContent:addProject")} title={uiI18n.t("shellContent:addProject")}><Icon name="plus" size={16} /></IconButton></div></div>
				<SidebarCollapse open={projectsExpanded} id={projectsListId}>
					{() => <nav aria-label={uiI18n.t("shellContent:projectList")}>
						{visibleProjects.map((project) => {
							const isCollapsed = collapsed.has(project.id);
							const history = projectHistory.histories.get(project.id) ?? [];
							const renderRows = () => {
								if (search) return history.map((chat) => renderChatRow(chat, history));
								// Newest first, pinned on top, then a flat preview: no date
								// buckets, because 今天/昨天 headers made short lists read as
								// navigation rather than chats. Expand in another five
								// rows at a time and only becomes 收起 on the last page.
								const limit = chatLimits.get(project.id) ?? CHAT_PREVIEW_LIMIT;
								const shown = history.slice(0, limit);
								const duplicates = duplicateChatTitles(shown);
								const complete = shown.length >= history.length;
								const rows: ReactNode[] = [];
								const pinnedChats = history.filter((chat) => chat.pinned);
								if (pinnedChats.length) rows.push(<div className="chat-group-label" key="pinned">{uiI18n.t("shellMessages:pinned", { count: pinnedChats.length })}</div>);
								rows.push(...shown.map((chat) => renderChatRow(chat, history, project.id, duplicates)));
								if (history.length > CHAT_PREVIEW_LIMIT) rows.push(<button type="button" key="more-chats" className="chat-more" aria-expanded={complete} title={uiI18n.t("shellMessages:chats", { count: history.length })} onClick={() => setChatLimits((previous) => {
									const next = new Map(previous);
									if (complete) next.delete(project.id);
									else next.set(project.id, limit + CHAT_PREVIEW_LIMIT);
									return next;
								})}><Icon name="chevron" size={13} /><span>{complete ? uiI18n.t("shellContent:collapse") : uiI18n.t("shellMessages:more", { count: history.length - shown.length })}</span></button>);
								return rows;
							};
							const isSelected = project.id === selectedProjectId;
							const bulk = selecting ? projectBulkState(project.id) : undefined;
							const projectExpanded = !isCollapsed || !!search;
							const selectAndToggleProject = () => {
								onSelectProject(project.id);
								setCollapsed((previous) => {
									const next = new Set(previous);
									if (isSelected && !previous.has(project.id)) next.add(project.id);
									else next.delete(project.id);
									return next;
								});
							};
							return <div className="project-group" key={project.id}>
								<div className={`project-row ${isSelected ? "selected" : ""}`} onContextMenu={(event) => openProjectMenu(event, project)}>
									{editing?.id === project.id ? renameInput() : <button className="project-select" disabled={navigationDisabled} onClick={selectAndToggleProject} aria-current={isSelected ? "true" : undefined} aria-expanded={projectExpanded} aria-controls={`${projectsListId}-${project.id}`} title={project.path}><Icon name={projectExpanded ? "folderOpen" : "folder"} size={15} /><span>{project.name}</span></button>}
									{bulk && !!bulk.ids.length && <button type="button" className={`project-check ${bulk.all ? "checked" : bulk.some ? "partial" : ""}`} role="checkbox" aria-checked={bulk.all ? "true" : bulk.some ? "mixed" : "false"} aria-label={uiI18n.t(bulk.all ? "shellMessages:deselectProjectChats" : "shellMessages:selectProjectChats", { name: project.name })} title={bulk.all ? uiI18n.t("shellMessages:deselectProjectChats", { name: project.name }) : uiI18n.t("shellMessages:selectProjectChats", { name: project.name })} disabled={disabled} onClick={() => toggleProjectBulk(project.id)}>{bulk.all ? <Icon name="check" size={14} /> : bulk.some ? <Icon name="minus" size={14} /> : null}</button>}
								</div>
								<SidebarCollapse open={projectExpanded} id={`${projectsListId}-${project.id}`}>
									{() => <div className="project-chats">
										{renderRows()}
										{!history.length && <span className="no-chats">{uiI18n.t("shellContent:noChatsYet")}</span>}
									</div>}
								</SidebarCollapse>
							</div>;
						})}
					</nav>}
				</SidebarCollapse>
				{!!recentChats.length && <section className="sidebar-recent" aria-label={uiI18n.t("shellContent:recentChats")}>
					<div className="section-label"><button type="button" className="section-name" onClick={() => setRecentExpanded((expanded) => !expanded)} aria-expanded={recentExpanded} aria-controls={recentListId} title={recentExpanded ? uiI18n.t("shellContent:collapseRecentChats") : uiI18n.t("shellContent:expandRecentChats")}>{uiI18n.t("shellContent:recent")}<span className={`section-toggle ${recentExpanded ? "expanded" : ""}`}><Icon name="chevron" size={13} /></span></button></div>
					<SidebarCollapse open={recentExpanded} id={recentListId}>{() => <>{recentChats.map((chat) => renderChatRow(chat, [], "recent", recentDuplicateTitles))}</>}</SidebarCollapse>
				</section>}
				</>}
			</div>
			{selecting && <div className="sidebar-bulk" role="group" aria-label={uiI18n.t("shellContent:manageSelectedChats")}>
				<div className="sidebar-bulk-meta">
					<span className="sidebar-bulk-count" role="status">{uiI18n.t("shellMessages:selected", { count: bulkCount, total: chats.length })}</span>
					<Button size="compact" variant="ghost" disabled={disabled || !chats.length} onClick={() => setBulkIds(bulkAll ? new Set() : new Set(chats.map((chat) => chat.id)))}>{bulkAll ? uiI18n.t("shellContent:deselectAll") : uiI18n.t("shellContent:selectAll")}</Button>
					<IconButton size="compact" onClick={exitBulkSelection} aria-label={uiI18n.t("shellContent:exitSelection")} title={uiI18n.t("shellContent:exitSelection")}><Icon name="close" size={13} /></IconButton>
				</div>
				<div className="sidebar-bulk-actions">
					<Button size="compact" variant="ghost" disabled={bulkActionsDisabled} title={bulkHint} onClick={bulkArchive}><Icon name="archive" size={14} />{uiI18n.t("shellContent:archive")}</Button>
					<Button size="compact" variant="ghost" disabled={bulkActionsDisabled} title={bulkHint} onClick={() => setBulkDeleting(true)}><Icon name="trash" size={14} />{uiI18n.t("shellContent:delete")}</Button>
				</div>
			</div>}
			{menu?.kind === "chat" && menuChat && <div className="sidebar-menu" ref={menuRef} style={{ left: menu.x, top: menu.y }} role="menu">
				<button disabled={navigationDisabled} onClick={() => { selectChatRow(menu.chatId, menu.scope); closeMenu(); }}><Icon name="message" size={14} />{uiI18n.t("shellContent:open")}</button>
				<button disabled={disabled} onClick={() => { startEdit({ id: menu.chatId, kind: "chat", text: menuChat.title, scope: menu.scope }); closeMenu(); }}><Icon name="edit" size={14} />{uiI18n.t("shellContent:rename")}</button>
				<button disabled={disabled} onClick={() => { onTogglePinChat(menu.chatId, !menuChat.pinned); closeMenu(); }}><Icon name="pin" size={14} />{menuChat.pinned ? uiI18n.t("shellContent:unpin") : uiI18n.t("shellContent:pinToTop")}</button>
				<button disabled={disabled || canCloseChat?.(menu.chatId) === false} onClick={() => { onArchiveChat(menu.chatId); closeMenu(); }}><Icon name="archive" size={14} />{uiI18n.t("shellContent:archive")}</button>
				<div className="sidebar-menu-divider" role="separator" />
				<button disabled={disabled} onClick={() => { setDeleting({ id: menu.chatId, kind: "chat", name: menuChat.title }); closeMenu(); }}><Icon name="close" size={14} />{uiI18n.t("shellContent:removeFromSidebar")}</button>
				<button className="danger" disabled={disabled || canCloseChat?.(menu.chatId) === false} onClick={() => { setDeleting({ id: menu.chatId, kind: "purge", name: menuChat.title, nativeEngine: menuChat.engine === "claude" ? "Claude" : menuChat.engine === "codex" ? "Codex" : undefined, hasFile: !!menuChat.sessionFile && menuChat.hasMessages }); closeMenu(); }}><Icon name="trash" size={14} />{uiI18n.t("shellContent:permanentlyDelete")}</button>
			</div>}
			{menu?.kind === "project" && menuProject && <div className="sidebar-menu" ref={menuRef} style={{ left: menu.x, top: menu.y }} role="menu" aria-label={uiI18n.t("shellMessages:project", { name: menuProject.name })}>
				<button disabled={disabled} onClick={() => { startEdit({ id: menuProject.id, kind: "project", text: menuProject.name }); closeMenu(); }}><Icon name="edit" size={14} />{uiI18n.t("shellContent:renameProject")}</button>
				<button disabled={disabled || projects.length <= 1 || chats.some((chat) => chat.projectId === menuProject.id && canCloseChat?.(chat.id) === false)} title={projects.length <= 1 ? uiI18n.t("shellContent:keepAtLeastOneProject") : undefined} onClick={() => { removeProject(menuProject); closeMenu(); }}><Icon name="trash" size={14} />{uiI18n.t("shellContent:removeProject")}</button>
			</div>}
		</aside>
	);
}
