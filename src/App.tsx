import { renderMessage } from "./i18n/message";
import { i18n as uiI18n } from "./i18n/core";
import { useTranslation } from "./i18n/react";
import type { Delivery } from "./chat/interactions";
import { drafts, hasDraft } from "./chat/drafts";
import { useConversationSearch } from "./chat/useConversationSearch";
import { conversationLabel, conversationTooltip } from "./chat/conversationDisplay";
import { HistorySearchDialog } from "./components/HistorySearchDialog";
import { SidebarPresentation } from "./components/SidebarPresentation";
import { dismissPopovers, Button, IconButton, Tooltip } from "./components/ui";
import { BrowserWorkspace } from "./components/BrowserWorkspace";
import { useBrowserPanel } from "./browser/useBrowserPanel";
import { browserNative } from "./browser/native";
import { useBrowserActions } from "./browser/useBrowserActions";
import { Icon } from "./components/Icon";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type SetStateAction } from "react";
import { invoke } from "./rpc/invoke";
import { usePiSessions } from "./chat/usePiSessions";
import { useSessionRef } from "./chat/useSessionValue";
import { setTaskbarIcon } from "./taskbarIcon";
import { nextCompletedUnread } from "./taskbarState";
import { MAX_PROJECTS, isArchived, isHarnessLocked, isHiddenProject, useWorkspace, visibleConversations, visibleProjects } from "./chat/workspace";
import { readHarnessConfig, type HarnessKind } from "./chat/harnessConfig";
import { useProviders } from "./chat/useProviders";
import { ModelContext } from "./chat/modelContext";
import { reconcile } from "./chat/modelOffers";
import type { ModelInfo } from "./chat/types";
import { VoyageWorkspace, useVoyagePanel } from "./components/VoyageWorkspace";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { ProjectDialog } from "./components/ProjectDialog";
import { ProjectListLimit } from "./components/ProjectListLimit";
import { useProjectGitActivity, useProjectGitPolling, useProjectGitStatus } from "./workbench/useProjectGitStatus";
import type { ImageAttachment } from "./chat/types";
import { SettingsWorkspace } from "./components/SettingsDialog";
import { TitleBarNav } from "./components/TitleBarNav";
import { isMacPlatform, type SettingsCategory, type SettingsDeferred, type SettingsRestrictions } from "./components/settingsNavigation";
import { ResizeSeparator } from "./components/ResizeSeparator";
import { useWebSearch } from "./chat/webSearch";
import { loadRecentOffers, normalizeRecentOfferIds, rememberOffer, saveRecentOffers } from "./chat/recentOffers";
import { ActivityBar } from "./components/ActivityBar";
import { ProjectWorkbenchPanel } from "./components/ProjectWorkbenchPanel";
import { invalidateProjectFiles } from "./workbench/projectFiles";
import { GitBranches, GitTreeWorkspace } from "./components/GitTree";
import { useGitHistory } from "./workbench/useGitHistory";
import { ProjectPreview } from "./components/ProjectPreview";
import { FileWorkspaceEmpty } from "./components/FileWorkspaceEmpty";
import { ProjectChangesNavigationContext } from "./workbench/projectChangesNavigation";
import { isFileWorkbenchTab, openPreviewTab, previewId, resolveBrowseProject, type FileWorkbenchTab, type PreviewMode, type PreviewTab, type WorkbenchTool } from "./workbench/projectWorkbench";
import { useGenerationStudio } from "./workbench/useGenerationStudio";
import { DesignWorkspace } from "./components/DesignWorkspace";
import { WorkspaceRoute } from "./components/WorkspaceRoute";
import { WorkspaceModeSwitcher } from "./components/WorkspaceModeSwitcher";
import { useWorkspaceMode } from "./workbench/useWorkspaceMode";
import type { WorkspaceMode } from "./workbench/workspaceMode";
import "./components/workspace-modes.css";
import type { Project } from "./chat/workspace";

const readPreferredWidth = (key: string, fallback: number, min: number, max: number) => {
	try {
		const value = Number(localStorage.getItem(key));
		return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
	} catch { return fallback; }
};

export default function App() {
	useTranslation("appShell");
	const library = useWorkspace();
	const { activeChat, activeProject } = library;
	const allChats = library.workspace?.chats ?? [];
	const shownProjects = useMemo(() => visibleProjects(library.workspace?.projects ?? []), [library.workspace?.projects]);
	const hiddenProjects = useMemo(() => (library.workspace?.projects ?? []).filter(isHiddenProject).map((project) => ({ ...project, chatCount: allChats.filter((chat) => chat.projectId === project.id).length })), [library.workspace?.projects, allChats]);
	useProjectGitPolling(shownProjects);
	const activeProjectGit = useProjectGitStatus(activeProject);
	const projectHasGit = !!activeProjectGit.status;
	const visibleChats = useMemo(() => {
		const projectIds = new Set(shownProjects.map((project) => project.id));
		return visibleConversations(allChats).filter((chat) => projectIds.has(chat.projectId));
	}, [allChats, shownProjects]);
	const archivedChats = useMemo(() => allChats.filter((chat) => isArchived(chat) && shownProjects.some((project) => project.id === chat.projectId)), [allChats, shownProjects]);
	// Sidebar highlight: set by a project click, cleared as soon as a chat is
	// opened, so an open chat never keeps its project looking selected.
	const [selectedProjectId, setSelectedProjectId] = useState<string>();
	const [settingsCategory, setSettingsCategory] = useState<SettingsCategory>();
	const providerConfig = useProviders();
	const pool = usePiSessions(activeChat?.id, visibleChats, shownProjects, providerConfig.offers, { config: providerConfig.error ? undefined : providerConfig.config, ready: !providerConfig.loading, deferReload: !!settingsCategory }, library.updateChat);
	useProjectGitActivity(pool.messages, pool.agentRunningIds, allChats, shownProjects);
	const { session } = pool;
	const { state, connected, actions } = session;
	const { modelNotice, setModelNotice } = session;
	const { workspaceMode, setWorkspaceMode, activeTool, codeTool, designTool, setActiveTool } = useWorkspaceMode();
	// The activity rail owns the mode switch. Flushing the draft and closing popovers
	// before the route changes keeps what was typed in one workspace from leaking away.
	const switchWorkspaceMode = (next: WorkspaceMode) => { void drafts.flush(); dismissPopovers(); setWorkspaceMode(next); };
	const lastFileTab = useRef<FileWorkbenchTab>(isFileWorkbenchTab(codeTool) ? codeTool : "files");
	useEffect(() => { if (isFileWorkbenchTab(codeTool)) lastFileTab.current = codeTool; }, [codeTool]);
	const generationStudio = useGenerationStudio(activeProject);
	useEffect(() => {
		if (!providerConfig.config) return;
		void generationStudio.images.refresh();
		void generationStudio.videos.refresh();
	}, [providerConfig.config, generationStudio.images.refresh, generationStudio.videos.refresh]);
	const generationKind = designTool === "video-generation" ? "video" : "image";
	const [codeSidebarOpen, setCodeSidebarOpen] = useState(() => { if (window.innerWidth <= 760) return false; try { return localStorage.getItem("skiff.sidebar.open") !== "false"; } catch { return true; } });
	const [designSidebarOpen, setDesignSidebarOpen] = useState(() => { if (window.innerWidth <= 760) return false; try { return localStorage.getItem("skiff.design.sidebar.open") !== "false"; } catch { return true; } });
	const sidebarOpen = workspaceMode === "code" ? codeSidebarOpen : designSidebarOpen;
	const setSidebarOpen = useCallback((value: SetStateAction<boolean>) => workspaceMode === "code" ? setCodeSidebarOpen(value) : setDesignSidebarOpen(value), [workspaceMode]);
	useEffect(() => { try { localStorage.setItem("skiff.sidebar.open", String(codeSidebarOpen)); localStorage.setItem("skiff.design.sidebar.open", String(designSidebarOpen)); } catch { /* Layout remains usable without storage. */ } }, [codeSidebarOpen, designSidebarOpen]);
	useEffect(() => { try { localStorage.setItem("skiff.workbench.v1", JSON.stringify({ version: 1, tool: activeTool })); } catch { /* Tool selection remains available for this run. */ } }, [activeTool]);
	const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
	const [codeSidebarWidth, setCodeSidebarWidth] = useState(() => readPreferredWidth("skiff.sidebar.width", 272, 200, 420));
	const [designSidebarWidth, setDesignSidebarWidth] = useState(() => readPreferredWidth("skiff.design.sidebar.width", 216, 200, 320));
	const sidebarWidth = workspaceMode === "code" ? codeSidebarWidth : designSidebarWidth;
	const [voyageWidth, setVoyageWidth] = useState(() => readPreferredWidth("skiff.voyage.width", 260, 240, 480));
	const [voyageExpanded, toggleVoyagePanel] = useVoyagePanel();
	const browserPanel = useBrowserPanel(activeChat?.id, workspaceMode === "code" && codeTool === "chats");
	const [browserFocus, setBrowserFocus] = useState<{ chatId?: string; version: number }>({ version: 0 });
	const [browserWidth, setBrowserWidth] = useState(() => readPreferredWidth("skiff.browser.width", 560, 320, 1000));
	const commitBrowserWidth = useCallback((value: number) => { setBrowserWidth(value); try { localStorage.setItem("skiff.browser.width", String(value)); } catch { /* Width remains available without storage. */ } }, []);
	const toggleBrowser = () => { if (!browserPanel.expanded) setBrowserFocus((value) => ({ chatId: activeChat?.id, version: value.version + 1 })); browserPanel.setExpanded(!browserPanel.expanded); };
	const toggleVoyage = () => {
		if (browserPanel.expanded) { browserPanel.setExpanded(false); if (!voyageExpanded) toggleVoyagePanel(); }
		else toggleVoyagePanel();
	};
	useEffect(() => {
		const resize = () => setViewportWidth(window.innerWidth);
		window.addEventListener("resize", resize);
		return () => window.removeEventListener("resize", resize);
	}, []);
	// Chromium freezes :hover when the pointer leaves the window, leaving the
	// last panel's scrollbar thumb painted on an unfocused window; dim the
	// capsule thumbs until the pointer re-enters (see .scrollbar-frozen).
	useEffect(() => {
		const freeze = () => document.body.classList.add("scrollbar-frozen");
		const thaw = () => document.body.classList.remove("scrollbar-frozen");
		document.documentElement.addEventListener("mouseleave", freeze);
		window.addEventListener("blur", freeze);
		window.addEventListener("mousemove", thaw);
		return () => {
			document.documentElement.removeEventListener("mouseleave", freeze);
			window.removeEventListener("blur", freeze);
			window.removeEventListener("mousemove", thaw);
		};
	}, []);
	const [projectDialogOpen, setProjectDialogOpen] = useState(false);
	const [purgeError, setPurgeError] = useState<{ key: "browserCleanup" | "deleteFailed" | "deleteProjectFailed"; detail: string }>();
	const [lifecyclePending, setLifecyclePending] = useState(false);
	const lifecycleLock = useRef(false);
	const [manualBrowseProjectId, setManualBrowseProjectId] = useState<string>();
	const browse = useMemo(() => resolveBrowseProject(shownProjects, activeProject?.id, manualBrowseProjectId), [shownProjects, activeProject?.id, manualBrowseProjectId]);
	useEffect(() => { if (manualBrowseProjectId && !browse.manualProjectId) setManualBrowseProjectId(undefined); }, [browse.manualProjectId, manualBrowseProjectId]);
	const [previewTabs, setPreviewTabs] = useState<PreviewTab[]>([]);
	const [activePreviewId, setActivePreviewId] = useState<string>();
	const [workbenchRevision, setWorkbenchRevision] = useState(0);
	const [readingFocused, setReadingFocused] = useState(false);
	const readingSidebar = useRef(false);
	const toggleReadingFocus = useCallback(() => {
		if (readingFocused) { setCodeSidebarOpen(readingSidebar.current); setReadingFocused(false); }
		else { readingSidebar.current = codeSidebarOpen; setCodeSidebarOpen(false); setReadingFocused(true); }
	}, [readingFocused, codeSidebarOpen]);
	useEffect(() => {
		if (!readingFocused) return;
		if (codeSidebarOpen) { setReadingFocused(false); return; }
		const readingTab = previewTabs.find((tab) => tab.id === activePreviewId);
		if (workspaceMode !== "code" || !["files", "git"].includes(codeTool) || !readingTab || readingTab.mode === "diff") {
			setCodeSidebarOpen(readingSidebar.current); setReadingFocused(false);
		}
	}, [readingFocused, codeSidebarOpen, workspaceMode, codeTool, previewTabs, activePreviewId]);
	const openDocumentPreview = useCallback((incoming: PreviewTab) => {
		setPreviewTabs((current) => openPreviewTab(current, incoming).tabs.map((tab) => tab.id === incoming.id ? { ...tab, mode: incoming.mode } : tab));
		setActivePreviewId(incoming.id);
	}, []);
	const gitHistory = useGitHistory(browse.project, workspaceMode === "code" && codeTool === "git-tree", workbenchRevision, (project) => { invalidateProjectFiles(project.id); setWorkbenchRevision((value) => value + 1); });
	const search = useWebSearch(actions, connected, session.reconnect, session.owner, session.isCurrent);
	const busy = state.isStreaming || session.pending;
	const [recentOfferIds, setRecentOfferIds] = useState<string[]>(loadRecentOffers);
	const validOfferIds = useMemo(() => new Set(providerConfig.offers.map((offer) => offer.offerId).filter((id): id is string => !!id)), [providerConfig.offers]);
	useEffect(() => {
		const pruned = normalizeRecentOfferIds(recentOfferIds, validOfferIds);
		if (pruned.length !== recentOfferIds.length || pruned.some((id, index) => id !== recentOfferIds[index])) setRecentOfferIds(pruned);
		saveRecentOffers(pruned);
	}, [recentOfferIds, validOfferIds]);
	const orderedOffers = useMemo(() => {
		const rank = new Map(recentOfferIds.map((id, index) => [id, index]));
		return providerConfig.offers.map((offer, index) => ({ offer, index })).sort((a, b) => (rank.get(a.offer.offerId ?? "") ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.offer.offerId ?? "") ?? Number.MAX_SAFE_INTEGER) || a.index - b.index).map(({ offer }) => offer);
	}, [providerConfig.offers, recentOfferIds]);
	const pendingRecentOffer = useSessionRef<{ id: string; assistantCount: number }>(session.owner, () => undefined);
	useEffect(() => {
		const assistantCount = state.messages.filter((message) => message.role === "assistant").length;
		if (pendingRecentOffer.current && assistantCount > pendingRecentOffer.current.assistantCount && !state.isStreaming && !state.lastError) {
			setRecentOfferIds((ids) => rememberOffer(ids, pendingRecentOffer.current?.id ?? "", validOfferIds));
			pendingRecentOffer.current = undefined;
		}
		if (pendingRecentOffer.current && state.lastError && !busy) pendingRecentOffer.current = undefined;
	}, [state.isStreaming, state.lastError, state.messages.length, busy, validOfferIds]);
	const [windowFocused, setWindowFocused] = useState(() => typeof document === "undefined" ? true : document.hasFocus() && document.visibilityState === "visible");
	useEffect(() => {
		const syncFocus = () => setWindowFocused(document.hasFocus() && document.visibilityState === "visible");
		const markFocused = () => setWindowFocused(document.visibilityState === "visible");
		const markBlurred = () => setWindowFocused(false);
		window.addEventListener("focus", markFocused);
		window.addEventListener("blur", markBlurred);
		window.addEventListener("pointerdown", markFocused);
		document.addEventListener("visibilitychange", syncFocus);
		return () => {
			window.removeEventListener("focus", markFocused);
			window.removeEventListener("blur", markBlurred);
			window.removeEventListener("pointerdown", markFocused);
			document.removeEventListener("visibilitychange", syncFocus);
		};
	}, []);
	const viewingChatId = workspaceMode === "code" && !settingsCategory && codeTool === "chats" ? activeChat?.id : undefined;
	const visibleChatIds = useMemo(() => new Set(visibleChats.map((chat) => chat.id)), [visibleChats]);
	const agentRunningKey = Array.from(pool.agentRunningIds).sort().join("\0");
	const previousAgentRunning = useRef<Set<string>>(new Set());
	const [completedUnreadIds, setCompletedUnreadIds] = useState<Set<string>>(() => new Set());
	useEffect(() => {
		const currentRunning = new Set(pool.agentRunningIds);
		const previousRunning = previousAgentRunning.current;
		previousAgentRunning.current = currentRunning;
		setCompletedUnreadIds((currentUnread) => {
			const next = nextCompletedUnread({ previousRunning, currentRunning, currentUnread, existingChatIds: visibleChatIds, viewingChatId, windowFocused });
			if (next.size === currentUnread.size && [...next].every((id) => currentUnread.has(id))) return currentUnread;
			return next;
		});
	}, [agentRunningKey, visibleChatIds, viewingChatId, windowFocused]);
	const hasCompletedUnread = completedUnreadIds.size > 0;
	// Show the amber-leaf completion mark when an agent finishes in the background,
	// returning to the idle green leaf once the user enters that conversation.
	useEffect(() => { void setTaskbarIcon(hasCompletedUnread).catch(() => undefined); }, [hasCompletedUnread]);
	const navigationDisabled = lifecyclePending || search.busy || !library.workspace;
	const locked = navigationDisabled || session.loading;
	// A running conversation must not change its model or browser tooling.
	// Those pages stay editable, but their edits only apply on the next
	// session, so a busy run is a deferred note rather than a hard lock.
	const settingsRestrictions = useMemo<SettingsRestrictions>(() => ({
		websearch: locked ? uiI18n.t("appShell:loadingChat") : undefined,
		providers: locked || providerConfig.loading ? uiI18n.t("appShell:loadingConfig") : undefined,
		archives: locked ? uiI18n.t("appShell:loadingWorkspace") : undefined,
	}), [locked, providerConfig.loading]);
	const settingsDeferred = useMemo<SettingsDeferred>(() => ({
		websearch: busy ? uiI18n.t("appShell:nextSession") : undefined,
		providers: busy ? uiI18n.t("appShell:nextSession") : undefined,
	}), [busy]);
	// Opening from the footer resumes the tab last used, like a desktop preferences window.
	const lastSettingsCategory = useRef<SettingsCategory>("appearance");
	const rememberSettingsCategory = useCallback((category: SettingsCategory) => { lastSettingsCategory.current = category; }, []);
	const openSettings = useCallback((category?: SettingsCategory) => {
		if (settingsCategory) return;
		// Only the navigation drawer may yield to settings; business dialogs
		// keep their ownership of keyboard and focus.
		if (document.querySelector("dialog[open]:not([data-variant='drawer'])")) return;
		dismissPopovers();
		if (window.innerWidth <= 760) setSidebarOpen(false);
		const target = category ?? lastSettingsCategory.current;
		setSettingsCategory(settingsRestrictions[target] ? "appearance" : target);
	}, [settingsCategory, settingsRestrictions]);
	const narrowViewport = viewportWidth <= 760;
	useEffect(() => { if (narrowViewport) setDesignSidebarOpen(false); }, [narrowViewport]);
	useEffect(() => { if (narrowViewport && browserPanel.expanded) setSidebarOpen(false); }, [narrowViewport, browserPanel.expanded]);
	useEffect(() => { if (narrowViewport && settingsCategory) setSidebarOpen(false); }, [narrowViewport, settingsCategory]);
	const desktopSidebarOpen = sidebarOpen && !narrowViewport;
	const sidebarMinimum = 200;
	const sidebarBounds = { min: sidebarMinimum, max: Math.max(sidebarMinimum, Math.min(workspaceMode === "design" ? 320 : 420, viewportWidth - 416)) };
	const shownSidebarWidth = Math.max(sidebarBounds.min, Math.min(sidebarWidth, sidebarBounds.max));
	const workspaceWidth = viewportWidth - 50 - (desktopSidebarOpen ? shownSidebarWidth + 8 : 0);
	const voyageBounds = { min: 240, max: Math.max(240, Math.min(480, workspaceWidth - 368)) };
	const shownVoyageWidth = Math.max(voyageBounds.min, Math.min(voyageWidth, voyageBounds.max));
	const setSidebarWidthFromDrag = useCallback((value: number) => workspaceMode === "code" ? setCodeSidebarWidth(value) : setDesignSidebarWidth(value), [workspaceMode]);
	const commitSidebarWidth = useCallback((value: number) => { setSidebarWidthFromDrag(value); try { localStorage.setItem(workspaceMode === "code" ? "skiff.sidebar.width" : "skiff.design.sidebar.width", String(value)); } catch { /* Width still applies for this session. */ } }, [workspaceMode, setSidebarWidthFromDrag]);
	const setVoyageWidthFromDrag = useCallback((value: number) => setVoyageWidth(value), []);
	const commitVoyageWidth = useCallback((value: number) => { setVoyageWidth(value); try { localStorage.setItem("skiff.voyage.width", String(value)); } catch { /* Width still applies for this session. */ } }, []);
	const runLifecycle = async (operation: () => Promise<void>) => {
		if (lifecycleLock.current) return;
		lifecycleLock.current = true; setLifecyclePending(true); setPurgeError(undefined);
		try { await operation(); }
		catch (error) { setPurgeError({ key: "browserCleanup", detail: String(error) }); }
		finally { lifecycleLock.current = false; setLifecyclePending(false); }
	};
	const archiveChat = useCallback(async (id: string) => {
		if (navigationDisabled || !pool.canClose(id)) return;
		const wasActive = activeChat?.id === id;
		await runLifecycle(async () => {
			await browserNative.retireChat(id);
			browserPanel.forget(id);
			library.archiveChat(id);
			if (wasActive && narrowViewport) setSidebarOpen(false);
		});
	}, [activeChat?.id, library, navigationDisabled, narrowViewport, pool.canClose]);
	const restoreArchivedChat = useCallback(async (id: string) => {
		if (locked || !pool.canClose(id)) return;
		await runLifecycle(async () => {
			await browserNative.restoreChat(id);
			browserPanel.forget(id);
			library.restoreChat(id);
			setSettingsCategory(undefined);
			if (narrowViewport) setSidebarOpen(false);
		});
	}, [library, locked, narrowViewport, pool.canClose]);
	const deleteArchivedChat = useCallback(async (id: string) => {
		if (navigationDisabled || !pool.canClose(id)) return;
		await runLifecycle(async () => {
			await browserNative.retireChat(id, true);
			browserPanel.forget(id);
			library.deleteChat(id);
		});
	}, [library, navigationDisabled, pool.canClose]);
	// Reap the owned browser/profile and transcript before removing the index.
	// A cleanup failure leaves the chat visible so the user can retry.
	const purgeChat = useCallback(async (id: string) => {
		if (navigationDisabled || !pool.canClose(id)) return;
		const chat = allChats.find((item) => item.id === id);
		if (!chat) return;
		await runLifecycle(async () => {
			setPurgeError(undefined);
			await browserNative.retireChat(id, true);
			browserPanel.forget(id);
			if ((chat.engine ?? "pi") === "pi" && chat.hasMessages && chat.sessionFile) {
				try { await invoke("delete_session_file", { sessionFile: chat.sessionFile }); }
				catch (error) { setPurgeError({ key: "deleteFailed", detail: String(error) }); return; }
			}
			library.deleteChat(id);
		});
	}, [allChats, library, navigationDisabled, pool.canClose]);
	// Hiding keeps every chat, session reference and draft so re-adding the same
	// folder later brings the whole group back.
	const hideProject = useCallback((id: string) => {
		if (navigationDisabled) return;
		const wasActive = activeChat?.projectId === id;
		library.hideProject(id);
		if (wasActive && narrowViewport) setSidebarOpen(false);
	}, [activeChat?.projectId, library, navigationDisabled, narrowViewport]);
	const purgeProject = useCallback(async (id: string) => {
		if (navigationDisabled) return;
		const chats = allChats.filter((chat) => chat.projectId === id);
		if (!chats.every((chat) => pool.canClose(chat.id))) return;
		await runLifecycle(async () => {
			setPurgeError(undefined);
			const failures: string[] = [];
			for (const chat of chats) {
				try { await browserNative.retireChat(chat.id, true); browserPanel.forget(chat.id); }
				catch (error) { failures.push(`${chat.title}：${String(error)}`); continue; }
				if ((chat.engine ?? "pi") !== "pi" || !chat.hasMessages || !chat.sessionFile) continue;
				try { await invoke("delete_session_file", { sessionFile: chat.sessionFile }); }
				catch (error) { failures.push(`${chat.title}：${String(error)}`); }
			}
			// Partial deletion would leave a project pointing at half-removed files,
			// so the index survives and the user can retry.
			if (failures.length) { setPurgeError({ key: "deleteProjectFailed", detail: failures.join("; ") }); return; }
			library.deleteProject(id);
		});
	}, [allChats, library, navigationDisabled, pool.canClose]);
	const isCodex = activeChat?.engine === "codex";
	const isExternalEngine = isCodex || activeChat?.engine === "claude";
	const displayModels = useMemo(() => providerConfig.fallback ? (isExternalEngine ? [] : state.availableModels) : orderedOffers.length ? reconcile(isExternalEngine ? undefined : state.model, orderedOffers, isExternalEngine ? [] : state.availableModels) : [], [state.model, state.availableModels, orderedOffers, providerConfig.fallback, isExternalEngine]);
	const displayModel = isExternalEngine ? state.model : activeChat?.selectedModel ? displayModels.find((model) => model.provider === activeChat.selectedModel?.provider && model.id === (activeChat.selectedModel.modelId ?? activeChat.selectedModel.id)) ?? { ...activeChat.selectedModel, name: activeChat.selectedModel.id } : undefined;
	const pricingModels = useMemo(() => {
		if (providerConfig.fallback) return state.availableModels;
		return orderedOffers.map((offer): ModelInfo => ({
			provider: offer.providerKey, id: offer.modelId, modelId: offer.modelId, name: offer.alias || offer.modelId, offerId: offer.offerId, relayId: offer.relayId, providerName: offer.relayName,
			cost: { input: offer.inputCost, output: offer.outputCost, cacheRead: offer.cacheReadCost, cacheWrite: offer.cacheWriteCost }, currency: offer.currency,
		}));
	}, [orderedOffers, providerConfig.fallback, state.availableModels]);
	const selectModel = useCallback(async (model: ModelInfo) => {
		const selected = await actions.setModel(model);
		if (selected && session.isCurrent() && model.offerId) setRecentOfferIds((ids) => rememberOffer(ids, model.offerId!, validOfferIds));
	}, [actions, session.isCurrent, validOfferIds]);
	const displayState = { ...state, model: displayModel, availableModels: isExternalEngine ? state.availableModels : displayModels };

	const selectChat = useCallback((id: string) => {
		if (navigationDisabled) return;
		setSelectedProjectId(undefined);
		library.selectChat(id); if (window.innerWidth <= 760) setSidebarOpen(false);
	}, [library, navigationDisabled]);
	const selectProject = useCallback((id: string) => {
		if (navigationDisabled) return;
		setSelectedProjectId(id);
		library.selectProject(id);
	}, [library, navigationDisabled]);
	const retrieval = useConversationSearch(visibleChats, library.workspace?.projects ?? [], pool.messages, activeChat?.id, session.loading ? undefined : session.owner.id, selectChat);
	const newDraft = useCallback(() => {
		if (navigationDisabled || !activeProject) return;
		setActiveTool("chats"); setActivePreviewId(undefined);
		void drafts.flush();
		setSelectedProjectId(undefined);
		// A saved chat can refer to a route that was removed or renamed since it
		// was last opened. New chats should inherit the model that is actually
		// active in the current session, rather than replaying that stale ID and
		// making pi reject the new session during startup.
		const defaultEngine = readHarnessConfig().defaultEngine;
		const selectedModel = defaultEngine === "pi" && !isExternalEngine && !providerConfig.error && !providerConfig.loading && displayModel && providerConfig.offers.some((offer) => offer.providerKey === displayModel.provider && offer.modelId === displayModel.id) ? {
			provider: displayModel.provider,
			id: displayModel.id,
			modelId: displayModel.modelId ?? displayModel.id,

			...(displayModel.offerId ? { offerId: displayModel.offerId } : {}),
		} : undefined;
		// Reusing today's empty draft keeps its pi process alive. That process can
		// predate a relay/route change, so rebuild it around the chosen model
		// instead of replaying a provider that pi rejects
		// with a fatal "Model not found".
		const reuseEmptyDraft = !!activeChat && activeChat.projectId === activeProject.id && !isHarnessLocked(activeChat) && !activeChat.hasDraft && !hasDraft(drafts.get(activeChat.id)) && pool.canClose(activeChat.id);
		library.createChat(activeProject.id, selectedModel, new Set(allChats.filter((chat) => !pool.canClose(chat.id) || hasDraft(drafts.get(chat.id))).map((chat) => chat.id)));
		if (reuseEmptyDraft && (activeChat?.engine ?? "pi") === defaultEngine) session.reconnect(selectedModel ? { provider: selectedModel.provider, id: selectedModel.id, modelId: selectedModel.modelId ?? selectedModel.id,  ...(selectedModel.offerId ? { offerId: selectedModel.offerId } : {}) } : undefined);
		if (window.innerWidth <= 760) setSidebarOpen(false);
	}, [library, navigationDisabled, activeProject, activeChat, displayModel, providerConfig.offers, providerConfig.error, providerConfig.loading, allChats, pool.canClose, session.reconnect, isExternalEngine]);
	const selectHarness = useCallback(async (engine: HarnessKind) => {
		if (!activeChat || !activeProject || navigationDisabled || lifecycleLock.current) return false;
		if (isHarnessLocked(activeChat) || state.messages.length || busy || session.loading || state.dialogs?.length || !session.canNavigate()) return false;
		if (engine === (activeChat.engine ?? "pi")) return true;
		// The draft keeps its ID; update the latest workspace atomically without an async send gap.
		library.selectHarness(activeChat.id, engine);
		return true;
	}, [activeChat, activeProject, navigationDisabled, library, state.messages.length, busy, session.loading, session.canNavigate, state.dialogs?.length]);
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
			if ((isMacPlatform() ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey && event.key === ",") {
				event.preventDefault(); openSettings(); return;
			}
			if (settingsCategory || document.querySelector("dialog[open]")) return;
			if ((isMacPlatform() ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "b") {
				event.preventDefault(); setSidebarOpen((value) => !value); return;
			}
			if (workspaceMode === "code" && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n") {
				event.preventDefault();
				newDraft();
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [newDraft, openSettings, settingsCategory, workspaceMode, setSidebarOpen]);

	const send = async (text: string, images?: ImageAttachment[], delivery?: Delivery) => {
		if (!activeChat || lifecycleLock.current) return false;
		if (!isExternalEngine && !providerConfig.fallback && !displayModel) { setModelNotice(uiI18n.t("appShell:chooseModel")); return false; }
		const accepted = await actions.prompt(text, images, delivery);
		if (accepted && displayModel?.offerId) pendingRecentOffer.current = { id: displayModel.offerId, assistantCount: state.messages.filter((message) => message.role === "assistant").length };
		if (accepted) library.updateChat(activeChat.id, { updatedAt: Date.now(), harnessLocked: true });
		return accepted;
	};
	const browserActions = useBrowserActions(activeChat?.id, browserPanel, actions, session.isCurrent, send);
	const selectTool = useCallback((tool: WorkbenchTool) => {
		// Any rail tool leaves settings and opens itself; only chats used to, so the other tools were dead clicks.
		if (settingsCategory) { setSettingsCategory(undefined); setActiveTool(tool === "files" ? lastFileTab.current : tool); setSidebarOpen(true); return; }
		if (tool === "files") tool = lastFileTab.current;
		// The studio owns its route now: picking a generation tool only selects the
		// mode, it never pulls the user out of the canvas they are looking at.
		if (activeTool === tool && sidebarOpen) { setSidebarOpen(false); return; }
		setActiveTool(tool); setSidebarOpen(true);
	}, [activeTool, sidebarOpen, settingsCategory]);
	const openProjectChanges = useCallback(() => {
		setManualBrowseProjectId(undefined);
		setActiveTool(projectHasGit ? "git" : "files");
		setSidebarOpen(true);
	}, [projectHasGit]);
	const openProjectPreview = useCallback((project: Project, path: string, mode: PreviewMode) => {
		const name = path.replaceAll("\\", "/").split("/").pop() ?? path;
		setPreviewTabs((current) => openPreviewTab(current, { projectId: project.id, projectName: project.name, root: project.path, path, name, mode }).tabs);
		setActivePreviewId(previewId(project.id, path));
		if (narrowViewport) setSidebarOpen(false);
	}, [narrowViewport]);
	const openResultFile = useCallback((path: string) => {
		if (!activeProject) return;
		setManualBrowseProjectId(undefined);
		setActiveTool("files");
		if (!narrowViewport) setSidebarOpen(true);
		openProjectPreview(activeProject, path, "file");
	}, [activeProject, narrowViewport, openProjectPreview]);
	const resultNavigation = useMemo(() => activeProject ? { root: activeProject.path, label: projectHasGit ? uiI18n.t("appShell:viewChanges") : uiI18n.t("appShell:viewFile"), onOpen: openProjectChanges, onOpenFile: openResultFile } : undefined, [activeProject, projectHasGit, openProjectChanges, openResultFile, uiI18n.resolvedLanguage]);
	const closeProjectPreview = useCallback((id: string) => {
		const index = previewTabs.findIndex((tab) => tab.id === id);
		const next = previewTabs.filter((tab) => tab.id !== id);
		setPreviewTabs(next);
		setActivePreviewId((active) => active === id ? next[Math.min(index, next.length - 1)]?.id : active);
	}, [previewTabs]);

	// Selecting a provider model updates the current session immediately; the
	// dialog only needs to close, because changing the configuration must never
	// restart a running conversation.
	const modelContext = useMemo(() => ({
		permissions: isCodex && state.codexPermissions && session.setPermissionMode && session.refreshPermissions ? { state: state.codexPermissions, cwd: activeProject?.path ?? "", disabled: !connected || busy || !!session.pending || !!state.dialogs?.length || !session.canNavigate(), select: session.setPermissionMode, refresh: session.refreshPermissions, reconnect: session.reconnect } : undefined,
		harness: activeChat && activeProject ? { engine: activeChat.engine ?? "pi", status: session.loading ? uiI18n.t("appShell:connecting") : !connected ? uiI18n.t("appShell:disconnected") : state.dialogs?.length ? uiI18n.t("appShell:awaitingConfirmation") : busy ? uiI18n.t("appShell:running") : uiI18n.t("appShell:connected"), locked: isHarnessLocked(activeChat) || state.messages.length > 0, canSelect: !navigationDisabled && !busy && !session.loading && !state.dialogs?.length && session.canNavigate(), catalogError: state.modelCatalogError, refreshModels: session.refreshModels, select: selectHarness, selectModel: actions.setModel, manage: () => openSettings("harness") } : undefined,
		configurationHint: session.modelBlocked,
		models: isExternalEngine ? state.availableModels : displayModels,
		pricingModels: isExternalEngine ? [] : pricingModels,
		current: displayModel,
		select: selectModel,
		manage: () => openSettings("providers"),
	}), [displayModels, displayModel, selectModel, pricingModels, openSettings, session.modelBlocked, isCodex, isExternalEngine, activeChat, activeProject, state.messages.length, state.modelCatalogError, state.availableModels, navigationDisabled, session.refreshModels, selectHarness, actions.setModel, session.canNavigate, session.loading, connected, state.dialogs?.length, busy, state.codexPermissions, session.setPermissionMode, session.refreshPermissions, session.reconnect, session.pending]);

	// The header belongs to the chat column so the rail divider can run from the
	// title bar to the bottom edge, the way Codex splits its panes. The folder mark
	// names the owning project only on hover, so the title line stays short.
	const voyageOpen = workspaceMode === "code" && voyageExpanded && !browserPanel.expanded;
	const chatHeader = (
		<header className="chat-header">
			{activeProject && <Tooltip text={activeProject.name} align="start"><span className="header-project" role="img" aria-label={uiI18n.t("appShell:project", { name: activeProject.name })}><Icon name="folder" size={16} /></span></Tooltip>}
			<div className="header-title">
				<div className="header-title-row"><span title={activeChat ? conversationTooltip(activeChat) : undefined}>{activeChat ? conversationLabel(activeChat) : uiI18n.t("appShell:newChat")}</span></div>
			</div>
			<div className="header-actions">
				{busy && <span className="working"><span className="dot busy" />{state.isStreaming ? uiI18n.t("appShell:running") : uiI18n.t("appShell:waiting")}</span>}
				{workspaceMode === "code" && activeChat && <>
					{!isExternalEngine && <Tooltip text={uiI18n.t("appShell:browser")}><IconButton className="browser-trigger" size="compact" aria-label={uiI18n.t("appShell:browser")} aria-pressed={browserPanel.expanded} onClick={toggleBrowser}><Icon name="globe" /></IconButton></Tooltip>}
					<Tooltip text={uiI18n.t("appShell:voyage")}><IconButton className="voyage-trigger" size="compact" aria-label={uiI18n.t("appShell:voyage")} aria-pressed={voyageOpen} onClick={toggleVoyage}><Icon name="gauge" /></IconButton></Tooltip>
				</>}
			</div>
		</header>
	);
	const workspaceAlerts = <>
		{retrieval.notice && <div className="workspace-alert" role="status">{renderMessage(retrieval.notice)}<Button variant="ghost" onClick={retrieval.closeNotice}>{uiI18n.t("appShell:close")}</Button></div>}
		{library.error && <div className="workspace-alert" role="alert"><span>{renderMessage(library.error)}</span><Button variant="ghost" onClick={library.workspace ? library.clearError : () => void library.initialize()} disabled={library.loading}>{library.workspace ? uiI18n.t("appShell:close") : uiI18n.t("appShell:retry")}</Button></div>}
		{purgeError && <div className="workspace-alert" role="alert"><span>{uiI18n.t(`appShell:${purgeError.key}`, { detail: purgeError.detail })}</span><Button variant="ghost" onClick={() => setPurgeError(undefined)}>{uiI18n.t("appShell:close")}</Button></div>}
	</>;

	// Code and Design mount settings in different shells; both render this one element.
	const settingsWorkspace = settingsCategory && <SettingsWorkspace onRetryModels={() => void providerConfig.refresh()} initialCategory={settingsCategory} images={generationStudio.images} videos={generationStudio.videos} prompt={{ sessionPath: session.sessionFile }} onBrowserSaved={() => { setSettingsCategory(undefined); session.reconnect(); }} restrictions={settingsRestrictions} deferred={settingsDeferred} providers={{ configError: providerConfig.error, relays: providerConfig.relays, usdCnyRate: providerConfig.usdCnyRate, onPreviewBatch: providerConfig.previewRelayBatch, onBatch: providerConfig.batchRelays, onSaveRelay: providerConfig.saveRelay, onDeleteRelay: providerConfig.deleteRelay, onSetRelayEnabled: providerConfig.setRelayEnabled, onTest: providerConfig.test, onCancelTest: providerConfig.cancelTest, onDiscover: providerConfig.discover }} statistics={{ chats: allChats, projects: library.workspace?.projects ?? [], offers: providerConfig.offers, workspaceMode }} archives={{ chats: archivedChats, projects: library.workspace?.projects ?? [], busy: locked, canClose: pool.canClose, onRestore: restoreArchivedChat, onDelete: deleteArchivedChat }} search={search} onCategoryChange={rememberSettingsCategory} onClose={() => setSettingsCategory(undefined)} />;

	return (
		<ModelContext.Provider value={modelContext}>
		{pool.runtimes}
		<div className={`app ${sidebarOpen || settingsCategory ? "with-sidebar" : ""} ${settingsCategory ? "settings-open" : ""}`} data-workspace-mode={workspaceMode}>
			<TitleBar nav={<TitleBarNav sidebarOpen={sidebarOpen} onToggleSidebar={() => setSidebarOpen((value) => !value)}>{!settingsCategory && <WorkspaceModeSwitcher mode={workspaceMode} onChange={switchWorkspaceMode} />}</TitleBarNav>} />
			<div className="app-body" style={{ "--sidebar-width": `${shownSidebarWidth}px` } as CSSProperties}>
			{(!narrowViewport || !sidebarOpen) && <ActivityBar mode={workspaceMode} active={activeTool} panelOpen={sidebarOpen} settingsOpen={!!settingsCategory} onSelect={selectTool} onOpenSettings={() => openSettings()} />}
			<WorkspaceRoute className="workbench-shell code-workspace" active={workspaceMode === "code"} label={uiI18n.t("appShell:codeWorkspace")}>
{settingsCategory ? <SidebarPresentation active={!narrowViewport} label={uiI18n.t("appShell:settingsNavigation")} onClose={() => setSettingsCategory(undefined)}><div className="sidebar settings-sidebar"><div id="settings-sidebar-navigation" /></div></SidebarPresentation> : codeSidebarOpen && !(narrowViewport && (workspaceMode !== "code" || settingsCategory)) && <SidebarPresentation active={workspaceMode === "code"} activityBar={<ActivityBar mode={workspaceMode} active={codeTool} panelOpen={sidebarOpen} onSelect={selectTool} onOpenSettings={() => openSettings()} />} onClose={() => setSidebarOpen(false)}>{codeTool === "chats" ? <Sidebar projects={shownProjects} chats={visibleChats} activeId={activeChat?.id} selectedProjectId={selectedProjectId} disabled={navigationDisabled} runningIds={pool.runningIds} canCloseChat={pool.canClose} navigationDisabled={navigationDisabled} connected={connected} onNewChat={newDraft} statuses={pool.statuses} searchProgress={retrieval.progress} searchQuery={retrieval.query} onSearch={retrieval.setQuery} onSearchMatch={retrieval.openMatch} onSelectChat={selectChat} onSelectProject={selectProject} onAddProject={() => setProjectDialogOpen(true)} onRenameChat={library.renameChat} onRenameProject={library.renameProject} onDeleteChat={deleteArchivedChat} onHideProject={hideProject} onPurgeProject={purgeProject} onArchiveChat={archiveChat} onPurgeChat={purgeChat} onTogglePinChat={(id, pinned) => library.updateChat(id, { pinned })} /> : isFileWorkbenchTab(codeTool) && <ProjectWorkbenchPanel history={<GitBranches key={browse.project?.path} history={gitHistory} onSelect={(reference) => { gitHistory.selectRef(reference); if (narrowViewport) setSidebarOpen(false); }} />} tool={codeTool} onSelectTab={setActiveTool} projects={shownProjects} project={browse.project} following={!browse.manualProjectId} onSelectProject={setManualBrowseProjectId} onFollow={() => setManualBrowseProjectId(undefined)} onAddProject={() => setProjectDialogOpen(true)} onOpen={openProjectPreview} onMutated={() => setWorkbenchRevision((value) => value + 1)} />}</SidebarPresentation>}
			{workspaceMode === "code" && desktopSidebarOpen && !settingsCategory && <ResizeSeparator label={uiI18n.t("appShell:resizeNavigation")} value={shownSidebarWidth} bounds={sidebarBounds} onResize={setSidebarWidthFromDrag} onCommit={commitSidebarWidth} />}
			<ProjectChangesNavigationContext.Provider value={resultNavigation}>
			<main className={`workspace ${settingsCategory ? "settings-active" : ""}`}>
				{settingsCategory ? settingsWorkspace : <>
				<div className={`primary-view ${codeTool !== "chats" ? "preview-hidden" : ""}`}>{<BrowserWorkspace chatId={activeChat?.id} controls={browserPanel} browserActions={browserActions} availableWidth={workspaceWidth} width={browserWidth} onWidth={setBrowserWidth} onWidthCommit={commitBrowserWidth} focusRequest={browserFocus.chatId === activeChat?.id ? browserFocus.version : 0} busy={busy || session.loading} onSettings={() => openSettings("websearch")} onReconnect={session.reconnect}><VoyageWorkspace topBar={<>{chatHeader}{workspaceAlerts}</>} draftTarget={activeChat && activeProject ? { chatId: activeChat.id, cwd: activeProject.path, sessionFile: activeChat.hasMessages ? activeChat.sessionFile : undefined } : undefined} revealMessage={retrieval.reveal} modelNotice={modelNotice} key={`${session.owner.id ?? "loading"}:${session.owner.cwd ?? ""}`} state={displayState} loading={session.loading} connected={connected && !lifecyclePending} pending={session.pending || lifecyclePending} actions={actions} onSend={send} onReconnect={session.reconnect} projectName={activeProject?.name} railWidth={shownVoyageWidth} availableWidth={workspaceWidth} onRailWidth={setVoyageWidthFromDrag} onRailWidthCommit={commitVoyageWidth} expanded={voyageOpen} onToggle={toggleVoyage} /></BrowserWorkspace>}</div>
				<GitTreeWorkspace key={browse.project?.path} project={browse.project} history={gitHistory} branchesOpen={sidebarOpen} hidden={codeTool !== "git-tree"} onBack={() => setActiveTool("chats")} onBranches={() => setSidebarOpen((value) => !value)} />
				{/* Keep previews mounted while another tool owns the workspace so returning restores their scroll position. */}
				{(previewTabs.length > 0 || isFileWorkbenchTab(codeTool)) && <div className={`file-workspace-view ${codeTool !== "files" && codeTool !== "git" ? "preview-hidden" : ""}`}>{activePreviewId ? <ProjectPreview onOpen={openDocumentPreview} focused={readingFocused} onFocusReading={toggleReadingFocus} tabs={previewTabs} activeId={activePreviewId} revision={workbenchRevision} onActivate={setActivePreviewId} onClose={closeProjectPreview} onMode={(id, mode) => setPreviewTabs((current) => current.map((tab) => tab.id === id ? { ...tab, mode } : tab))} onBack={() => setActiveTool("chats")} /> : <FileWorkspaceEmpty project={browse.project} tool={codeTool === "git" ? "git" : "files"} />}</div>}
			</>}
			</main>
			</ProjectChangesNavigationContext.Provider>
			</WorkspaceRoute>
			{settingsCategory && workspaceMode === "design" ? <div className="workbench-shell"><SidebarPresentation active={!narrowViewport} label={uiI18n.t("appShell:settingsNavigation")} onClose={() => setSettingsCategory(undefined)}><div className="sidebar settings-sidebar"><div id="settings-sidebar-navigation" /></div></SidebarPresentation><main className="workspace settings-active">{settingsWorkspace}</main></div> : <DesignWorkspace active={workspaceMode === "design"} kind={generationKind} studio={generationStudio} onKind={(kind) => setActiveTool(kind === "image" ? "image-generation" : "video-generation")} onConfigure={(kind) => openSettings(kind === "image" ? "images" : "videos")} sidebarOpen={designSidebarOpen && !(narrowViewport && !!settingsCategory)} onCloseSidebar={() => setDesignSidebarOpen(false)} sidebarResize={workspaceMode === "design" && desktopSidebarOpen && <ResizeSeparator label={uiI18n.t("appShell:resizeDesign")} value={shownSidebarWidth} bounds={sidebarBounds} onResize={setSidebarWidthFromDrag} onCommit={commitSidebarWidth} />} activityBar={<ActivityBar mode="design" active={designTool} panelOpen={designSidebarOpen} onSelect={selectTool} onOpenSettings={() => openSettings()} />} project={activeProject} onOpenCodeFile={(project, path) => { if (activeProject?.id !== project.id) library.selectProject(project.id); setActiveTool("files"); openProjectPreview(project, path, "file"); setCodeSidebarOpen(true); }} />}
			</div>
			{retrieval.historyView && <HistorySearchDialog {...retrieval.historyView} onClose={retrieval.closeHistory} />}
			{shownProjects.length > MAX_PROJECTS ? <ProjectListLimit projects={shownProjects} onRemove={(ids) => { for (const id of ids) library.hideProject(id); }} /> : projectDialogOpen && <ProjectDialog projects={shownProjects} hidden={hiddenProjects} onAdd={library.addProject} onRestore={library.restoreProject} onClose={() => setProjectDialogOpen(false)} />}
		</div>
		</ModelContext.Provider>
	);
}

