import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { browserNative, type BrowserDependencies, type BrowserStatus, type BrowserTab } from "../browser/native";
import { browserControlLabels, browserHost, browserTabLabel, canWatchBrowser } from "../browser/model";
import { watchBrowser, type BrowserStreamPhase, type BrowserViewer } from "../browser/viewer";
import { browserViewport, browserZoomLevels, browserZoomPercent, defaultBrowserZoom, isBrowserZoom, nextBrowserZoom } from "../browser/viewport";
import { attachBrowserInput, browserPoint } from "../browser/input";
import type { BrowserActions } from "../browser/useBrowserActions";
import type { BrowserPanelControls } from "../browser/useBrowserPanel";
import { Button, IconButton, Popover } from "./ui";
import { Icon } from "./Icon";
import { BrowserAddress } from "./BrowserAddress";
import { browserDestination, isNewTab } from "../browser/history";

type BrowserInputHandle = { flush: () => Promise<void>; focus?: () => void };
interface BrowserPageHandle {
	send: (value: Record<string, unknown>, status: BrowserStatus) => boolean;
	reload: (status: BrowserStatus) => boolean;
	navigate: (url: string, status: BrowserStatus) => boolean;
	history: (direction: "back" | "forward", status: BrowserStatus) => boolean;
}

function BrowserFavicon({ url }: { url: string }) {
	useTranslation("workspaceContent");
	const [failed, setFailed] = useState(false);
	const host = browserHost(url);
	useEffect(() => { setFailed(false); }, [host]);
	if (!host || failed) return <Icon name="globe" size={14} />;
	return <img className="browser-favicon" src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`} alt="" width={14} height={14} draggable={false} onError={() => setFailed(true)} />;
}

const checkModifiers = (event: MouseEvent) => (event.altKey ? 1 : 0) | (event.ctrlKey ? 2 : 0) | (event.metaKey ? 4 : 0) | (event.shiftKey ? 8 : 0);

/** The page is live but the AI owns it: the first human gesture interrupts the task and is
 * then replayed into the page, so taking over never costs the click that requested it. */
function TakeoverLayer({ canvas, viewer, takeOver, inputHandle }: { canvas: RefObject<HTMLCanvasElement>; viewer: MutableRefObject<BrowserViewer | undefined>; takeOver: () => Promise<BrowserStatus | undefined>; inputHandle: MutableRefObject<BrowserInputHandle | undefined> }) {
	useTranslation("workspaceContent");
	const layer = useRef<HTMLDivElement>(null);
	const takeover = useRef(takeOver); takeover.current = takeOver;
	useEffect(() => {
		const element = layer.current;
		if (!element) return;
		let disposed = false;
		let pointerBusy = false;
		let pumping = false;
		const wheel = { x: 0, y: 0, at: { x: 0, y: 0 }, modifiers: 0 };
		const point = (event: { clientX: number; clientY: number }) => browserPoint(canvas.current?.getBoundingClientRect() ?? { left: 0, top: 0, width: 0, height: 0 }, canvas.current ?? { width: 0, height: 0 }, event.clientX, event.clientY, viewer.current?.scale() ?? 1);
		const focusInput = () => requestAnimationFrame(() => inputHandle.current?.focus?.());
		const pointerdown = (event: PointerEvent) => {
			if (pointerBusy || disposed || ![0, 1, 2].includes(event.button)) return;
			event.preventDefault(); event.stopPropagation();
			const location = point(event);
			const button = ["left", "middle", "right"][event.button] ?? "left";
			const modifiers = checkModifiers(event);
			pointerBusy = true;
			void takeover.current().then((status) => {
				// The takeover layer unmounts as soon as control flips to human; that cleanup
				// must not swallow the gesture that requested the takeover. A vanished viewer
				// still drops it because there is no socket to replay into.
				const active = viewer.current;
				if (!status || !location || !active) return;
				active.send({ type: "input_mouse", eventType: "mousePressed", ...location, button, buttons: 1, clickCount: 1, modifiers }, status);
				active.send({ type: "input_mouse", eventType: "mouseReleased", ...location, button, buttons: 0, clickCount: 1, modifiers }, status);
				focusInput();
			}).finally(() => { pointerBusy = false; });
		};
		const flushWheel = async () => {
			if (pumping || disposed || (!wheel.x && !wheel.y)) return;
			pumping = true;
			const deltaX = Math.max(-4000, Math.min(4000, wheel.x));
			const deltaY = Math.max(-4000, Math.min(4000, wheel.y));
			const at = wheel.at; const modifiers = wheel.modifiers;
			wheel.x = 0; wheel.y = 0;
			const status = await takeover.current();
			if (status) viewer.current?.send({ type: "input_mouse", eventType: "mouseWheel", x: at.x, y: at.y, deltaX, deltaY, modifiers }, status);
			pumping = false;
			if (wheel.x || wheel.y) void flushWheel();
		};
		const onWheel = (event: WheelEvent) => {
			const location = point(event);
			if (!location || disposed) return;
			event.preventDefault(); event.stopPropagation();
			const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? (canvas.current?.height ?? 1) : 1;
			wheel.x += event.deltaX * factor; wheel.y += event.deltaY * factor;
			wheel.at = location; wheel.modifiers = checkModifiers(event);
			void flushWheel();
		};
		const contextmenu = (event: Event) => event.preventDefault();
		element.addEventListener("pointerdown", pointerdown);
		element.addEventListener("wheel", onWheel, { passive: false });
		element.addEventListener("contextmenu", contextmenu);
		return () => {
			disposed = true;
			element.removeEventListener("pointerdown", pointerdown);
			element.removeEventListener("wheel", onWheel);
			element.removeEventListener("contextmenu", contextmenu);
		};
	}, [canvas, viewer, inputHandle]);
	return <div ref={layer} className="browser-takeover" data-label={uiI18n.t("workspaceContent:clickTheViewToTakeControl")} aria-hidden="true" />;
}

function BrowserScreen({ status, controls, actions, inputHandle, pageHandle, onReload, onAction, zoom, onPhase, takeOver }: {
	status: BrowserStatus;
	controls: BrowserPanelControls;
	actions: BrowserActions;
	inputHandle: MutableRefObject<BrowserInputHandle | undefined>;
	pageHandle: MutableRefObject<BrowserPageHandle | undefined>;
	onReload: (ok: boolean, error?: string) => void;
	onAction: (name: string, ok: boolean, error?: string) => void;
	zoom: number;
	onPhase: (phase: BrowserStreamPhase) => void;
	takeOver: () => Promise<BrowserStatus | undefined>;
}) {
	useTranslation("workspaceContent");
	const canvas = useRef<HTMLCanvasElement>(null);
	const screen = useRef<HTMLDivElement>(null);
	const keyboard = useRef<HTMLTextAreaElement>(null);
	const viewer = useRef<BrowserViewer>();
	const current = useRef(controls); current.current = controls;
	const [phase, setPhase] = useState<BrowserStreamPhase>("connecting");
	const [attempt, retry] = useState(0);
	const live = phase === "live";
	const synced = useRef("");
	// Chrome renders the page at this density, so a click maps from bitmap pixels back to page
	// CSS pixels by dividing by it — even while the panel box and the page viewport differ.
	const density = useRef(2);
	// Chrome lays pages out in the panel's CSS box, so zoom shrinks the viewport instead of
	// the picture: the page grows while the stream keeps its pixel density.
	useEffect(() => {
		// The picture is drawn into the canvas box, so that box — not the surrounding panel —
		// is the page viewport. A different box letterboxes the picture and softens it.
		const element = canvas.current ?? screen.current;
		if (!element) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		const apply = (attempts = 0) => {
			// Chrome's window is pinned at 2x, so the picture is always twice the CSS viewport
			// on any display; the display's own density no longer changes the sharpness.
			const request = browserViewport(element.clientWidth, element.clientHeight, 2, zoom);
			if (!request) return;
			density.current = request.scale;
			const key = `${status.chatId}:${status.generation}:${zoom}:${request.width}x${request.height}@${request.scale}`;
			if (key === synced.current) return;
			synced.current = key;
			void browserNative.viewport({ chatId: status.chatId, generation: status.generation }, request.width, request.height, request.scale).catch(() => {
				if (synced.current !== key) return;
				synced.current = "";
				// A resize can arrive while the browser is busy with a command; retrying keeps the
				// page viewport matching the panel instead of leaving the picture stretched.
				if (attempts < 2) retryTimer = setTimeout(() => apply(attempts + 1), 600);
			});
		};
		const observer = new ResizeObserver(() => { clearTimeout(timer); clearTimeout(retryTimer); timer = setTimeout(() => apply(), 200); });
		observer.observe(element);
		apply();
		return () => { observer.disconnect(); clearTimeout(timer); clearTimeout(retryTimer); };
	}, [status.chatId, status.generation, live, zoom]);
	const reportPhase = (value: BrowserStreamPhase) => { setPhase(value); onPhase(value); };
	useEffect(() => {
		if (!canvas.current) return;
		viewer.current = watchBrowser(status, canvas.current, {
			phase: reportPhase,
			status: (value) => current.current.updateStatus(value),
			url: (url) => current.current.updateUrl(status, url),
			reload: onReload,
			action: onAction,
		}, () => density.current);
		return () => { viewer.current?.dispose(); viewer.current = undefined; };
	}, [status.chatId, status.generation, attempt]);
	useEffect(() => {
		const active = viewer.current;
		if (!active) return;
		pageHandle.current = {
			send: (value, target) => active.send(value, target),
			reload: (target) => active.reload(target),
			navigate: (url, target) => active.navigate(url, target),
			history: (direction, target) => active.history(direction, target),
		};
		return () => { pageHandle.current = undefined; };
	}, [status.chatId, status.generation, attempt]);
	const interactive = phase === "live" && status.control === "human" && !actions.pending;
	useEffect(() => {
		if (!interactive || !canvas.current || !keyboard.current || !viewer.current) return;
		const input = attachBrowserInput(keyboard.current, canvas.current, viewer.current, status, () => viewer.current?.scale() ?? 1);
		inputHandle.current = input;
		return () => { input.dispose(); if (inputHandle.current === input) inputHandle.current = undefined; };
	}, [interactive, status.controlVersion, status.generation, attempt]);
	const takeover = status.control === "ai" || status.control === "stopped";
	return <div className="browser-screen" data-phase={phase} ref={screen}>
		<canvas ref={canvas} role="img" aria-label={uiI18n.t("workspaceContent:browserViewForThisChat")} />
		{interactive && <textarea ref={keyboard} className="browser-input" aria-label={uiI18n.t("workspaceContent:browserKeyboardInput")} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} />}
		{phase === "live" && takeover && !actions.pending && <TakeoverLayer canvas={canvas} viewer={viewer} takeOver={takeOver} inputHandle={inputHandle} />}
		{phase !== "live" && <div className="browser-screen-message" role="status"><Icon name={phase === "disconnected" ? "wifi" : "clock"} size={24} /><strong>{phase === "disconnected" ? uiI18n.t("workspaceContent:viewDisconnected") : phase === "waiting" ? uiI18n.t("workspaceContent:waitingForTheBrowserView") : uiI18n.t("workspaceContent:connectingToTheView")}</strong><p>{phase === "disconnected" ? uiI18n.t("workspaceContent:thisViewHasExpiredReconnectToLoadTheLatest") : uiI18n.t("workspaceContent:connectToThisChatsBrowser")}</p>{phase === "disconnected" && <Button onClick={() => { current.current.refresh(); retry((value) => value + 1); }}>{uiI18n.t("workspaceContent:reconnectView")}</Button>}</div>}
	</div>;
}

export function BrowserPanel({ chatId, controls, browserActions, compact, maximized, focusRequest, busy, onSettings, onReconnect, onCollapse, onMaximize }: {
	chatId: string;
	controls: BrowserPanelControls;
	browserActions: BrowserActions;
	compact: boolean;
	maximized: boolean;
	focusRequest: number;
	busy: boolean;
	onSettings: () => void;
	onReconnect: () => void;
	onCollapse: () => void;
	onMaximize: () => void;
}) {
	useTranslation("workspaceContent");
	const { status, error } = controls;
	const inputHandle = useRef<BrowserInputHandle>();
	const pageHandle = useRef<BrowserPageHandle>();
	const panel = useRef<HTMLElement>(null);
	const menuAnchor = useRef<HTMLButtonElement>(null);
	const statusRef = useRef(status); statusRef.current = status;
	const mounted = useRef(true);
	const operationLock = useRef(false);
	const [tabPending, setTabPending] = useState(false);
	useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
	const [dependencies, setDependencies] = useState<BrowserDependencies>();
	const [dependencyError, setDependencyError] = useState<string>();
	const [checking, setChecking] = useState(false);
	const [preparing, setPreparing] = useState(false);
	const [actionError, setActionError] = useState<string>();
	const [check, recheck] = useState(0);
	const [menu, setMenu] = useState(false);
	const [editing, setEditing] = useState<string>();
	const [opening, setOpening] = useState(false);
	const [phase, setPhase] = useState<BrowserStreamPhase>("connecting");
	const [zoom, setZoom] = useState<number>(() => {
		try { const stored = Number(localStorage.getItem("skiff.browser.zoom")); return isBrowserZoom(stored) ? stored : defaultBrowserZoom; } catch { return defaultBrowserZoom; }
	});
	const changeZoom = (value: number) => {
		const level = isBrowserZoom(value) ? value : defaultBrowserZoom;
		setZoom(level);
		try { localStorage.setItem("skiff.browser.zoom", String(level)); } catch { /* storage may be unavailable */ }
	};
	useEffect(() => {
		let disposed = false;
		setChecking(true); setDependencyError(undefined);
		void browserNative.dependencies().then((value) => { if (!disposed) setDependencies(value); }).catch((reason) => { if (!disposed) setDependencyError(String(reason)); }).finally(() => { if (!disposed) setChecking(false); });
		return () => { disposed = true; };
	}, [check]);
	useEffect(() => { if (focusRequest || compact) panel.current?.focus(); }, [focusRequest, compact]);
	useEffect(() => { setEditing(undefined); setMenu(false); setPhase("connecting"); }, [status?.generation, status?.activeTabId]);
	useEffect(() => { if (!canWatchBrowser(status)) setPhase("connecting"); }, [status?.control]);
	const collapse = () => { setMenu(false); onCollapse(); requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".browser-trigger")?.focus()); };
	const live = phase === "live" && !error;
	const watch = canWatchBrowser(status) && !error;
	const failed = status && ["disconnected", "faulted"].includes(status.control);
	const applyStatus = (value: BrowserStatus) => { if (!mounted.current) return; statusRef.current = value; controls.updateStatus(value); };
	const ensureHuman = async (): Promise<BrowserStatus | undefined> => {
		const current = statusRef.current;
		if (!current || browserActions.pending) return undefined;
		if (current.control === "human") return current;
		if (current.control === "ai" || current.control === "stopped") return browserActions.run("takeOver");
		return undefined;
	};
	const beginAddress = (value?: string) => {
		const current = statusRef.current;
		if (!current) return;
		setActionError(undefined);
		setEditing(value ?? current.url ?? "");
	};
	const editAddress = async () => {
		if (browserActions.pending || tabPending) return;
		beginAddress(statusRef.current?.url ?? "");
	};
	const runTabOperation = async (operation: (next: BrowserStatus) => Promise<void>) => {
		if (operationLock.current || browserActions.pending) return;
		operationLock.current = true; setTabPending(true); setActionError(undefined);
		const target = statusRef.current;
		try {
			const next = await ensureHuman();
			if (!next || !mounted.current || next.generation !== target?.generation || statusRef.current?.generation !== target.generation) return;
			await operation(next);
		} catch (reason) { if (mounted.current) { setActionError(String(reason)); controls.refresh(); } }
		finally { operationLock.current = false; if (mounted.current) setTabPending(false); }
	};
	const commitAddress = (text: string) => runTabOperation(async (next) => {
		const updated = await browserNative.navigate(next, browserDestination(text));
		if (!mounted.current || statusRef.current?.generation !== next.generation) return;
		applyStatus(updated); setEditing(undefined);
	});
	const manageTab = (action: Parameters<typeof browserNative.tab>[1]) => runTabOperation(async (next) => {
		const updated = await browserNative.tab(next, action);
		if (!mounted.current || statusRef.current?.generation !== next.generation) return;
		applyStatus(updated); setEditing(undefined);
		if (updated.control === "closed") collapse();
	});
	const closeTab = (tab: BrowserTab) => {
		if (!tab.id || operationLock.current || browserActions.pending) return;
		if ((statusRef.current?.tabs.length ?? 0) > 1) { void manageTab({ type: "close", tabId: tab.id }); return; }
		operationLock.current = true; setTabPending(true);
		const generation = statusRef.current?.generation;
		void browserActions.run("close", inputHandle.current?.flush).then((closed) => {
			if (mounted.current && closed?.control === "closed" && statusRef.current?.generation === generation) collapse();
		}).finally(() => { operationLock.current = false; if (mounted.current) setTabPending(false); });
	};
	const history = async (direction: "back" | "forward") => {
		const next = await ensureHuman();
		if (!next) return;
		if (!pageHandle.current?.history(direction, next)) setActionError(uiI18n.t("workspaceContent:connectTheViewToBrowseHistory"));
	};
	const reloadPage = async () => {
		const next = await ensureHuman();
		if (!next) return;
		setActionError(undefined);
		if (!pageHandle.current?.reload(next)) setActionError(uiI18n.t("workspaceContent:connectTheViewToRefreshThePage"));
	};
	const reloadResult = (ok: boolean, failure?: string) => { if (!ok) setActionError(failure ?? uiI18n.t("workspaceContent:couldNotRefreshThePageReconnectTheView")); };
	const actionResult = (name: string, ok: boolean, failure?: string) => { if (!ok) setActionError(failure ?? uiI18n.t("details:browserActionFailed", { action: name === "navigate" ? uiI18n.t("workspaceContent:navigation") : uiI18n.t("workspaceContent:history") })); else setActionError(undefined); };
	const returnToAi = () => { setMenu(false); void browserActions.run("return", inputHandle.current?.flush); };
	const readCurrentPage = () => { setMenu(false); void browserActions.run("read", inputHandle.current?.flush); };
	const continueTask = () => void browserActions.run("continue");
	const closeBrowser = () => { setMenu(false); void browserActions.run("close", inputHandle.current?.flush); };
	const openBrowser = async () => {
		if (!chatId || busy || opening) return;
		setOpening(true); setActionError(undefined);
		try {
			const opened = await browserNative.start(chatId, true);
			applyStatus(opened);
			controls.refresh();
		} catch (reason) { setActionError(String(reason)); }
		finally { setOpening(false); }
	};
	const prepare = async () => {
		if (!status || busy || preparing) return;
		setPreparing(true); setActionError(undefined);
		try { const closed = await browserNative.close(status); controls.updateStatus(closed); controls.refresh(); onReconnect(); }
		catch (reason) { setActionError(String(reason)); }
		finally { setPreparing(false); }
	};
	const zoomable = watch;
	const zoomPercent = browserZoomPercent(zoom);
	const host = browserHost(status?.url);
	const tabs: BrowserTab[] = status?.tabs.length && !["closed", "closing"].includes(status.control)
		? status.tabs
		: [{ id: "", title: status?.control === "closed" ? uiI18n.t("workspaceContent:browser") : status?.title ?? uiI18n.t("workspaceContent:browser"), url: status?.control === "closed" ? "" : status?.url ?? "", active: true }];
	const tabsAvailable = !!status && ["ai", "human", "stopped"].includes(status.control) && !browserActions.pending && !tabPending;
	const blank = watch && !!status?.activeTabId && isNewTab(status.url);
	const returnable = status?.control === "human" || status?.control === "stopped";
	const manualAvailable = !!dependencies?.enabled && dependencies.ready && !busy && !checking;
	return <section className="browser-panel" ref={panel} tabIndex={-1} aria-label={uiI18n.t("workspaceContent:browserView")} aria-description={browserActions.pending ? uiI18n.t("workspaceContent:processingControlRequest") : browserControlLabels[status?.control ?? "closed"]} data-chat-id={chatId} data-generation={status?.generation ?? ""} data-control={status?.control ?? "none"} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); collapse(); } }}>
		<header className="browser-panel-header">
			<div className="browser-tabs" role="tablist" aria-label={uiI18n.t("workspaceContent:browserTabs")}>
				{tabs.map((tab) => {
					const label = browserTabLabel(tab);
					return <div key={tab.id || "current"} className={`browser-tab${tab.active ? " is-active" : ""}`} role="tab" aria-selected={tab.active} aria-label={label} tabIndex={tab.active ? 0 : -1} title={tab.url || label} onClick={() => { if (tab.active || !tab.id) return; void manageTab({ type: "select", tabId: tab.id }); }} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); if (!tab.active && tab.id) void manageTab({ type: "select", tabId: tab.id }); } }}>
						<BrowserFavicon url={tab.url} />
						<span className="browser-tab-title">{label}</span>
						<button type="button" className="browser-tab-close" aria-label={uiI18n.t("details:closeTab", { name: label })} title={uiI18n.t("workspaceContent:closeTab")} disabled={!tabsAvailable} onClick={(event) => { event.stopPropagation(); void closeTab(tab); }}><Icon name="close" size={12} /></button>
					</div>;
				})}
				<button type="button" className="browser-new-tab" aria-label={uiI18n.t("workspaceContent:newTab")} title={uiI18n.t("workspaceContent:newTab")} disabled={!tabsAvailable} onClick={() => void manageTab({ type: "new" })}><Icon name="plus" size={14} /></button>
			</div>
			<div className="browser-panel-header-actions">
				<IconButton size="compact" aria-label={maximized ? uiI18n.t("workspaceContent:restoreBrowserWidth") : uiI18n.t("workspaceContent:maximizeBrowser")} title={maximized ? uiI18n.t("workspaceContent:restoreBrowserWidth") : uiI18n.t("workspaceContent:maximizeBrowser")} disabled={compact} onClick={onMaximize}><Icon name={maximized ? "collapse" : "expand"} size={16} /></IconButton>
				<IconButton size="compact" aria-label={compact ? uiI18n.t("workspaceContent:backToChat") : uiI18n.t("workspaceContent:collapseBrowser")} title={compact ? uiI18n.t("workspaceContent:backToChat") : uiI18n.t("workspaceContent:collapseBrowser")} onClick={collapse}><Icon name={compact ? "arrowLeft" : "panel"} size={16} /></IconButton>
			</div>
		</header>
		{!blank && <div className="browser-toolbar">
			<div className="browser-nav" role="group" aria-label={uiI18n.t("workspaceContent:pageNavigation")}>
				<IconButton size="compact" aria-label={uiI18n.t("workspaceContent:back")} title={status?.canGoBack ? uiI18n.t("workspaceContent:back") : uiI18n.t("workspaceContent:noPreviousPage")} disabled={!live || !status?.canGoBack || !!browserActions.pending} onClick={() => void history("back")}><Icon name="arrowLeft" size={16} /></IconButton>
				<IconButton size="compact" aria-label={uiI18n.t("workspaceContent:forward")} title={status?.canGoForward ? uiI18n.t("workspaceContent:forward") : uiI18n.t("workspaceContent:noNextPage")} disabled={!live || !status?.canGoForward || !!browserActions.pending} onClick={() => void history("forward")}><Icon name="arrowRight" size={16} /></IconButton>
				<IconButton size="compact" aria-label={uiI18n.t("workspaceContent:refreshPage")} title={uiI18n.t("workspaceContent:reloadCurrentPage")} disabled={!live || !!browserActions.pending} onClick={() => void reloadPage()}><Icon name="refresh" size={16} /></IconButton>
			</div>
			<div className={`browser-address${editing !== undefined ? " is-editing" : ""}`}>
				{editing !== undefined
					? <BrowserAddress initialValue={editing} onSubmit={(text) => void commitAddress(text)} onCancel={() => setEditing(undefined)} disabled={!tabsAvailable} />
					: <button type="button" className="browser-address-display" aria-label={uiI18n.t("workspaceContent:addressBar")} title={status?.url ?? uiI18n.t("workspaceContent:noPageOpen")} onClick={() => void editAddress()}>{host || uiI18n.t("workspaceContent:newTab2")}</button>}
			</div>
			<IconButton ref={menuAnchor} size="compact" aria-label={uiI18n.t("workspaceContent:moreBrowserActions")} aria-haspopup="menu" aria-expanded={menu} title={uiI18n.t("workspaceContent:moreBrowserActions")} disabled={!status} onClick={() => setMenu((value) => !value)}><Icon name="more" size={16} /></IconButton>
			{menu && <Popover anchor={menuAnchor} onClose={() => setMenu(false)} className="browser-menu" role="menu" aria-label={uiI18n.t("workspaceContent:browserMenu")}>
				<div className="browser-menu-zoom" role="group" aria-label={uiI18n.t("workspaceContent:pageZoom")}>
					<IconButton size="compact" aria-label={uiI18n.t("workspaceContent:zoomOut")} title={zoomable ? uiI18n.t("workspaceContent:zoomOut") : uiI18n.t("workspaceContent:zoomIsAvailableWhenTheViewIsReady")} disabled={!zoomable || zoom <= browserZoomLevels[0]} onClick={() => changeZoom(nextBrowserZoom(zoom, -1))}><Icon name="minus" size={16} /></IconButton>
					<button type="button" className="browser-zoom-value" disabled={!zoomable} aria-label={uiI18n.t("details:zoom", { percent: zoomPercent })} title={uiI18n.t("workspaceContent:clickToResetTo100")} onClick={() => changeZoom(defaultBrowserZoom)}>{zoomPercent}%</button>
					<IconButton size="compact" aria-label={uiI18n.t("workspaceContent:zoomIn")} title={zoomable ? uiI18n.t("workspaceContent:zoomIn") : uiI18n.t("workspaceContent:zoomIsAvailableWhenTheViewIsReady")} disabled={!zoomable || zoom >= browserZoomLevels[browserZoomLevels.length - 1]} onClick={() => changeZoom(nextBrowserZoom(zoom, 1))}><Icon name="plus" size={16} /></IconButton>
				</div>
				{(returnable || status?.requiresSnapshot) && <span className="browser-menu-separator" role="presentation" />}
				{returnable && <Button size="compact" variant="ghost" className="browser-menu-item" role="menuitem" disabled={!!browserActions.pending || busy} loading={browserActions.pending === "read"} onClick={readCurrentPage}><Icon name="globe" size={16} /><span>{uiI18n.t("workspaceContent:askAiToReadThisPage")}</span></Button>}
				{returnable && <Button size="compact" variant="ghost" className="browser-menu-item" role="menuitem" disabled={!!browserActions.pending || busy} loading={browserActions.pending === "return"} onClick={returnToAi}><Icon name="spark" size={16} /><span>{uiI18n.t("workspaceContent:handBackToAi")}</span></Button>}
				{status?.requiresSnapshot && status.control === "ai" && <Button size="compact" variant="ghost" className="browser-menu-item" role="menuitem" disabled={!!browserActions.pending || busy} loading={browserActions.pending === "continue"} onClick={continueTask}><Icon name="arrowRight" size={16} /><span>{uiI18n.t("workspaceContent:continueBrowsingTask")}</span></Button>}
				<span className="browser-menu-separator" role="presentation" />
				<Button size="compact" variant="ghost" className="browser-menu-item" role="menuitem" disabled={!!browserActions.pending} loading={browserActions.pending === "close"} onClick={closeBrowser}><Icon name="close" size={16} /><span>{uiI18n.t("workspaceContent:closeBrowser")}</span></Button>
			</Popover>}
		</div>}
		{browserActions.error && <p className="browser-panel-error" role="alert">{renderMessage(browserActions.error)}</p>}
		{blank ? <div className="browser-new-page"><BrowserAddress key={`${status?.generation}:${status?.activeTabId}`} initialValue="" newTab onSubmit={(text) => void commitAddress(text)} disabled={!tabsAvailable} /></div> : watch && status ? controls.visible ? <BrowserScreen key={`${status.chatId}:${status.generation}`} status={status} controls={controls} actions={browserActions} inputHandle={inputHandle} pageHandle={pageHandle} onReload={reloadResult} onAction={actionResult} zoom={zoom} onPhase={setPhase} takeOver={ensureHuman} /> : <div className="browser-empty"><Icon name="monitor" size={28} /><strong>{uiI18n.t("workspaceContent:viewPaused")}</strong><p>{uiI18n.t("workspaceContent:returnToThisChatToSeeTheLatestView")}</p></div> : <div className="browser-empty" role="status">
			<Icon name={error || dependencyError || failed ? "wifi" : status?.control === "starting" ? "clock" : "monitor"} size={28} />
			<strong>{error ? uiI18n.t("workspaceContent:browserServiceUnavailable") : status?.control === "starting" ? uiI18n.t("workspaceContent:startingBrowser") : failed ? browserControlLabels[status.control] : status?.control === "closing" ? uiI18n.t("workspaceContent:closingBrowser") : status?.control === "closed" ? uiI18n.t("workspaceContent:browserClosed") : !dependencies ? uiI18n.t("workspaceContent:checkingBrowser") : !dependencies.ready ? uiI18n.t("workspaceContent:browserNotReady") : !dependencies.enabled ? uiI18n.t("workspaceContent:aiBrowserDisabled") : uiI18n.t("workspaceContent:openTheBrowserToGetStarted")}</strong>
			<p>{renderMessage(error ?? dependencyError ?? status?.error ?? (failed ? uiI18n.t("workspaceContent:reopeningClosesCurrentPagesAndKeepsThisChatsSignin") : status?.control === "starting" ? uiI18n.t("workspaceContent:theFirstLaunchMayTakeAFewSecondsThe") : status?.control === "closed" ? uiI18n.t("workspaceContent:currentPagesAreClosedOpenTheBrowserYourselfOr") : dependencies && !dependencies.ready ? dependencies.message : dependencies && !dependencies.enabled ? uiI18n.t("workspaceContent:enableItInSettingsToBrowseYourselfOrLet") : uiI18n.t("workspaceContent:enterAUrlOrOpenATabHandThe")))}</p>
			{failed && <><p>{uiI18n.t("workspaceContent:preparingAgainClosesCurrentPagesAndKeepsThisChats")}</p><div className="browser-empty-actions">{manualAvailable && <Button variant="primary" disabled={opening || busy} loading={opening} onClick={() => void openBrowser()}>{uiI18n.t("workspaceContent:reopenBrowser")}</Button>}<Button disabled={busy || preparing} loading={preparing} title={busy ? uiI18n.t("workspaceContent:waitForTheCurrentTurnToFinishBeforePreparing") : undefined} onClick={() => void prepare()}>{uiI18n.t("workspaceContent:closeAndPrepareAgain")}</Button></div></>}
			{error && <Button onClick={controls.refresh}>{uiI18n.t("workspaceContent:checkAgain")}</Button>}
			{status?.control === "closed" && manualAvailable && <div className="browser-empty-actions"><Button variant="primary" disabled={opening || busy} loading={opening} onClick={() => void openBrowser()}>{uiI18n.t("workspaceContent:openBrowser")}</Button></div>}
			{!status && <div className="browser-empty-actions">{manualAvailable && <Button variant="primary" disabled={opening || busy} loading={opening} onClick={() => void openBrowser()}>{uiI18n.t("workspaceContent:openBrowser")}</Button>}<Button disabled={checking} onClick={() => { recheck((value) => value + 1); controls.refresh(); }}>{checking ? uiI18n.t("workspaceContent:checking") : uiI18n.t("workspaceContent:checkAgain")}</Button><Button onClick={onSettings}>{uiI18n.t("workspaceContent:browserSettings")}</Button></div>}
		</div>}
		{actionError && <p className="browser-panel-error" role="alert">{renderMessage(actionError)}</p>}
	</section>;
}
