import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { previewId, readFile, type DiffPreview, type FilePreview, type PreviewMode, type PreviewTab } from "../workbench/projectWorkbench";
import { Icon } from "./Icon";
import { FileTypeIcon } from "./FileTypeIcon";
import { CopyButton } from "./CopyButton";
import { Button, IconButton } from "./ui";
import { useProjectGitStatus } from "../workbench/useProjectGitStatus";
import { projectDiffCache } from "../workbench/projectDiffCache";
import { isMarkdownFile } from "../workbench/markdownDocument";
import { usePreviewScroll, type PreviewScroll } from "../workbench/usePreviewScroll";
import { MarkdownReader, type ReaderState } from "./MarkdownReader";
import type { CodeReaderMemory } from "../workbench/codeReaderState";

const CodeReader = lazy(() => import("./CodeReader").then((module) => ({ default: module.CodeReader })));

function ScrollPreview({ position, children }: { position: PreviewScroll; children: ReactNode }) {
	useTranslation("interactionContent");
	const { ref } = usePreviewScroll(position);
	return <div className="preview-content" ref={ref} tabIndex={0}>{children}</div>;
}

function ImageFilePreview({ content, mimeType, name }: { content: string; mimeType: string; name: string }) {
	useTranslation("interactionContent");
	return <div className="file-image-preview"><img src={`data:${mimeType};base64,${content}`} alt={uiI18n.t("interactionMessages:preview", { name })} /></div>;
}

export const DiffText = memo(function DiffText({ content }: { content: string }) {
	useTranslation("interactionContent");
	return <div className="diff-preview">{content.split("\n").map((line, index) => <div key={index} className={line.startsWith("+") && !line.startsWith("+++") ? "add" : line.startsWith("-") && !line.startsWith("---") ? "remove" : line.startsWith("@@") ? "hunk" : ""}><span>{index + 1}</span><code>{line || " "}</code></div>)}</div>;
});

function PreviewFileTab({ item, active, onActivate, onClose }: { item: PreviewTab; active: boolean; onActivate: (id: string) => void; onClose: (id: string) => void }) {
	useTranslation("interactionContent");
	const { status } = useProjectGitStatus({ path: item.root });
	const kind = status?.entries.find((entry) => entry.path.replaceAll("\\", "/") === item.path.replaceAll("\\", "/"))?.kind;
	return <div className={`preview-tab ${active ? "active" : ""}`} data-git-kind={kind} role="tab" aria-selected={active} title={`${item.projectName} · ${item.path}`}>
		<button className="preview-tab-open" onClick={() => onActivate(item.id)}><FileTypeIcon path={item.name} /><span>{item.name}</span></button>
		<IconButton className="preview-tab-close" size="compact" variant="ghost" aria-label={uiI18n.t("interactionMessages:closeFile", { name: item.name })} title={uiI18n.t("interactionMessages:closeFile", { name: item.name })} onClick={() => onClose(item.id)}><Icon name="close" size={14} /></IconButton>
	</div>;
}

export function ProjectPreview({ tabs, activeId, revision, onActivate, onClose, onMode, onBack, onOpen, focused, onFocusReading }: { tabs: PreviewTab[]; activeId?: string; revision: number; onActivate: (id: string) => void; onClose: (id: string) => void; onMode: (id: string, mode: PreviewMode) => void; onBack: () => void; onOpen: (tab: PreviewTab) => void; focused: boolean; onFocusReading: () => void }) {
	useTranslation("interactionContent");
	const tab = tabs.find((item) => item.id === activeId);
	const git = useProjectGitStatus(tab ? { path: tab.root } : undefined);
	const gitVersion = tab?.mode === "diff" ? git.status?.version : undefined;
	const [preview, setPreview] = useState<{ key: string; result?: FilePreview | DiffPreview; loading: boolean; error?: string }>();
	const [refresh, setRefresh] = useState(0);
	const request = useRef(0);
	const tabList = useRef<HTMLDivElement>(null);
	const positions = useRef(new Map<string, ReaderState>());
	const codePositions = useRef(new Map<string, CodeReaderMemory>());
	const transientPosition = useRef<PreviewScroll>({ top: 0, left: 0 });
	const [history, setHistory] = useState<{ tab: PreviewTab; position: ReaderState }[]>([]);
	const [toolsSlot, setToolsSlot] = useState<HTMLDivElement | null>(null);
	const [menu, setMenu] = useState<{ x: number; y: number }>();
	const menuRef = useRef<HTMLDivElement>(null);
	const [anchor, setAnchor] = useState<{ id: string; fragment: string; serial: number }>();
	const [largeAllowed, setLargeAllowed] = useState<string>();
	const positionKey = JSON.stringify([tab?.root, tab?.path, tab?.mode]);
	if (!positions.current.has(positionKey)) {
		positions.current.set(positionKey, { top: 0, left: 0, outline: false, finding: false, query: "" });
		if (positions.current.size > 64) positions.current.delete(positions.current.keys().next().value!);
	}
	const position = positions.current.get(positionKey)!;
	if (!codePositions.current.has(positionKey)) {
		codePositions.current.set(positionKey, {});
		if (codePositions.current.size > 64) codePositions.current.delete(codePositions.current.keys().next().value!);
	}
	const codePosition = codePositions.current.get(positionKey)!;
	const navigate = useCallback((path: string, fragment: string) => {
		if (!tab) return;
		setHistory((items) => [...items, { tab, position: { ...position } }].slice(-32));
		const id = previewId(tab.projectId, path);
		// Following a document link explicitly requests the rendered reading view.
		positions.current.set(JSON.stringify([tab.root, path, "file"]), { top: 0, left: 0, outline: false, finding: false, query: "" });
		setAnchor({ id, fragment, serial: Date.now() });
		onOpen({ ...tab, id, path, name: path.split("/").pop() ?? path, mode: "file" });
	}, [tab, position, onOpen]);
	const anchorHandled = useCallback(() => setAnchor(undefined), []);
	const goBack = () => {
		const previous = history[history.length - 1];
		if (!previous) return;
		positions.current.set(JSON.stringify([previous.tab.root, previous.tab.path, previous.tab.mode]), { ...previous.position });
		setAnchor(undefined);
		setHistory((items) => items.slice(0, -1));
		onOpen(previous.tab);
	};
	useEffect(() => { tabList.current?.querySelector(".preview-tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [activeId]);
	useLayoutEffect(() => {
		if (!menu || !menuRef.current) return;
		const node = menuRef.current;
		const bounds = node.getBoundingClientRect();
		node.style.left = `${Math.max(4, Math.min(menu.x, window.innerWidth - bounds.width - 4))}px`;
		node.style.top = `${Math.max(4, Math.min(menu.y, window.innerHeight - bounds.height - 4))}px`;
		node.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
	}, [menu]);
	useEffect(() => {
		if (!menu) return;
		const close = () => setMenu(undefined);
		const pointer = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) close(); };
		const key = (event: KeyboardEvent) => { if (event.key === "Escape" || event.key === "Tab") close(); };
		const scroll = (event: Event) => { if (!menuRef.current?.contains(event.target as Node)) close(); };
		window.addEventListener("pointerdown", pointer);
		window.addEventListener("keydown", key);
		window.addEventListener("resize", close);
		window.addEventListener("scroll", scroll, true);
		return () => {
			window.removeEventListener("pointerdown", pointer);
			window.removeEventListener("keydown", key);
			window.removeEventListener("resize", close);
			window.removeEventListener("scroll", scroll, true);
		};
	}, [menu]);
	const key = JSON.stringify([tab?.id, tab?.mode, tab?.root, tab?.path, gitVersion, refresh, revision]);
	const cached = tab?.mode === "diff" ? projectDiffCache.get(tab.root, tab.path) : undefined;
	const { result, loading, error } = preview?.key === key ? preview : { result: cached, loading: !!tab && !cached, error: undefined };
	const retryPreview = () => {
		if (tab?.mode === "diff") projectDiffCache.invalidate(tab.root, tab.path);
		setRefresh((value) => value + 1);
	};
	useEffect(() => {
		if (!tab) return;
		const ticket = ++request.current;
		const retained = tab.mode === "diff" ? projectDiffCache.get(tab.root, tab.path) : undefined;
		if (retained) { setPreview({ key, result: retained, loading: false }); return; }
		setPreview({ key, loading: true });
		const promise = tab.mode === "diff" ? projectDiffCache.load(tab.root, tab.path) : readFile(tab.root, tab.path);
		void promise.then((value) => { if (ticket === request.current) setPreview({ key, result: value, loading: false }); }).catch((reason) => { if (ticket === request.current) setPreview({ key, error: String(reason), loading: false }); });
		return () => { request.current += 1; };
	}, [key]);
	if (!tab) return null;
	const text = result?.kind === "text" ? result.content : undefined;
	const image = result?.kind === "image" && result.content && result.mimeType ? { content: result.content, mimeType: result.mimeType } : undefined;
	const markdown = isMarkdownFile(tab.path);
	const reading = markdown && tab.mode === "file" && typeof text === "string";
	const large = reading && text.length > 300_000 && largeAllowed !== key;
	const codeReading = !reading && tab.mode !== "diff" && typeof text === "string";
	const openMenu = (event: MouseEvent<HTMLElement>) => {
		if (!tab || document.querySelector("dialog[open]")) return;
		event.preventDefault();
		setMenu({ x: event.clientX, y: event.clientY });
	};
	const copyText = async (value: string) => {
		setMenu(undefined);
		try { await navigator.clipboard.writeText(value); } catch { /* Clipboard permission is best-effort. */ }
	};
	const absolutePath = `${tab.root.replaceAll("\\", "/").replace(/\/+$/, "")}/${tab.path}`;
	const viewMode = (mode: PreviewMode) => { setMenu(undefined); onMode(tab.id, mode); };
	return <section className="project-preview" aria-label={uiI18n.t("interactionContent:filePreview")} onContextMenu={openMenu}>
		<header className="preview-header">
			<Button size="compact" variant="ghost" onClick={onBack}><Icon name="arrow" />{uiI18n.t("interactionContent:backToChat")}</Button>
			<div className="preview-tabs" ref={tabList} role="tablist" aria-label={uiI18n.t("interactionContent:openFiles")}>{tabs.map((item) => <PreviewFileTab key={item.id} item={item} active={item.id === tab.id} onActivate={onActivate} onClose={onClose} />)}</div>
			<div className="document-view-actions">
				<div className="preview-reader-tools" ref={setToolsSlot} />
				{focused && !codeReading && (!reading || large) && <Button size="compact" variant="ghost" onClick={onFocusReading}>{uiI18n.t("interactionContent:exitFocus")}</Button>}
				{history.length > 0 && <Button size="compact" variant="ghost" onClick={goBack} title={uiI18n.t("interactionMessages:backToFile", { name: history[history.length - 1].tab.name })}>{uiI18n.t("interactionContent:previousDocument")}</Button>}
			</div>
		</header>
		{menu && createPortal(<div ref={menuRef} className="sidebar-menu preview-menu" role="menu" aria-label={tab.name} style={{ left: menu.x, top: menu.y }} onContextMenu={(event) => event.preventDefault()}>
			<button type="button" role="menuitem" onClick={() => void copyText(absolutePath)}><Icon name="file" size={14} />{uiI18n.t("interactionContent:copyFilePath")}</button>
			<button type="button" role="menuitem" onClick={() => void copyText(tab.name)}><Icon name="copy" size={14} />{uiI18n.t("interactionContent:copyFileName")}</button>
			<div className="sidebar-menu-divider" />
			{tab.mode === "diff"
				? <button type="button" role="menuitem" onClick={() => viewMode("file")}><Icon name="file" size={14} />{uiI18n.t("interactionContent:viewFile")}</button>
				: <button type="button" role="menuitem" disabled={!git.status} title={git.status ? undefined : uiI18n.t("interactionContent:diffNeedsGit")} onClick={() => viewMode("diff")}><Icon name="fileChanges" size={14} />{uiI18n.t("interactionContent:viewDiff")}</button>}
		</div>, document.body)}
		{reading && !large ? <MarkdownReader key={positionKey + key} text={text} root={tab.root} path={tab.path} state={position} anchor={anchor?.id === tab.id ? anchor : undefined} onAnchorHandled={anchorHandled} onOpen={navigate} focused={focused} onFocusReading={onFocusReading} /> : codeReading ? <Suspense fallback={<div className="preview-state">{uiI18n.t("interactionContent:loadingCodeReader")}</div>}><CodeReader key={positionKey + key} content={text} path={tab.path} memory={codePosition} focused={focused} onFocusReading={onFocusReading} toolsSlot={toolsSlot} /></Suspense> : <ScrollPreview key={loading ? `${positionKey}-loading` : positionKey} position={typeof text === "string" && !large || image ? position : transientPosition.current}>
			{loading && <div className="preview-state">{uiI18n.t("interactionContent:loading")}</div>}
			{error && <div className="preview-state error"><Icon name="alert" size={20} /><p>{uiI18n.t("interactionContent:cannotPreviewThisFile")}</p><span>{renderMessage(error)}</span><Button size="compact" onClick={retryPreview}>{uiI18n.t("interactionContent:retry")}</Button></div>}
			{result?.kind === "binary" && <div className="preview-state"><Icon name="file" size={24} /><p>{uiI18n.t("interactionContent:binaryContentCannotBePreviewedAsText")}</p></div>}
			{result?.kind === "tooLarge" && <div className="preview-state"><Icon name="file" size={24} /><p>{uiI18n.t("interactionContent:fileExceedsThePreviewSizeLimit")}</p><span>{(result.size / 1024 / 1024).toFixed(1)} MB</span></div>}
			{image && <ImageFilePreview content={image.content} mimeType={image.mimeType} name={tab.name} />}
			{large && <div className="preview-state"><p>{uiI18n.t("interactionContent:thisDocumentIsLargeAndMayTakeAWhileToRender")}</p><span>{uiI18n.t("interactionContent:renderOnDemandToAvoidDelaysWhenOpeningLarge")}</span><CopyButton text={text} label={uiI18n.t("readers:copyMarkdown")} /><Button size="compact" variant="ghost" onClick={() => setLargeAllowed(key)}>{uiI18n.t("interactionContent:renderAnyway")}</Button></div>}
			{tab.mode === "diff" && typeof text === "string" && <><DiffText content={text} />{(result as DiffPreview).truncated && <div className="workbench-limit">{uiI18n.t("interactionContent:diffExceeds2MbOnlyTheFirstPartIs")}</div>}</>}
		</ScrollPreview>}
	</section>;
}
