import { designCanvasLabel } from "../workbench/designCanvases";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { GenerationAsset, GenerationStudio } from "../workbench/useGenerationStudio";
import { assetCanvasId, ungroupedCanvasId, type DesignCanvas } from "../workbench/designCanvases";
import { CanvasNameDialog } from "./CanvasNameDialog";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import { Button, IconButton, Popover } from "./ui";

const visibleCount = 8;

function ConversationMenu({ canvas, archiveReason, onRename, onArchive, onDelete }: {
	canvas: DesignCanvas;
	archiveReason?: string;
	onRename: () => void;
	onArchive: () => void;
	onDelete: () => void;
}) {
	useTranslation("shellContent");
	const id = useId();
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	useEffect(() => {
		if (open) document.getElementById(id)?.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
	}, [id, open]);
	const close = () => { setOpen(false); trigger.current?.focus(); };
	return <span className="design-canvas-row-actions">
		<IconButton ref={trigger} size="compact" variant="ghost" aria-label={uiI18n.t("shellMessages:moreCanvas", { name: designCanvasLabel(canvas) })} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => open ? close() : setOpen(true)} onKeyDown={(event) => {
			if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); }
		}}><Icon name="more" size={16} /></IconButton>
		{open && createPortal(<Popover anchor={trigger} id={id} role="menu" aria-label={uiI18n.t("shellMessages:canvasActions", { name: designCanvasLabel(canvas) })} className="generation-actions-menu" onClose={() => setOpen(false)} onKeyDown={(event) => {
			if (event.key === "Tab") { close(); return; }
			if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
			event.preventDefault();
			const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
			const index = items.indexOf(document.activeElement as HTMLButtonElement);
			const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
			items[next]?.focus();
		}}>
			<Button role="menuitem" tabIndex={-1} variant="ghost" onClick={() => { close(); onRename(); }}><Icon name="edit" size={14} />{uiI18n.t("shellContent:rename")}</Button>
			<Button role="menuitem" tabIndex={-1} variant="ghost" aria-disabled={!!archiveReason || undefined} aria-describedby={archiveReason ? `${id}-reason` : undefined} onClick={() => { if (!archiveReason) { close(); onArchive(); } }}><Icon name="archive" size={14} />{uiI18n.t("shellContent:archive")}</Button>
			{archiveReason && <span className="design-archive-reason" id={`${id}-reason`}>{archiveReason}</span>}
			<Button role="menuitem" tabIndex={-1} variant="ghost" className="generation-menu-remove" onClick={() => { close(); onDelete(); }}><Icon name="trash" size={14} />{uiI18n.t("shellContent:delete")}</Button>
		</Popover>, trigger.current?.closest("dialog") ?? document.body)}
	</span>;
}

/** Studio navigation: a blank launcher, the library, then conversations newest first.
 *  Conversations are created by sending from the launcher, never by an empty "new" button. */
export function DesignSidebar({ studio, onOpenCanvas, onOpenArchives, onArchive }: { studio: GenerationStudio; onOpenCanvas: (id: string) => void; onOpenArchives: () => void; onArchive: (id: string) => boolean }) {
	useTranslation("shellContent");
	const earlyName = uiI18n.t("shellContent:earlierWorks");
	const [renaming, setRenaming] = useState<DesignCanvas>();
	const [removing, setRemoving] = useState<DesignCanvas>();
	const [showAll, setShowAll] = useState(false);
	const archivesButton = useRef<HTMLButtonElement>(null);
	const canvasId = studio.canvasId;
	const counts = new Map<string, number>();
	const latest = new Map<string, number>();
	const covers = new Map<string, GenerationAsset>();
	for (const asset of studio.assets) {
		if (asset.job?.removed ?? asset.removed) continue;
		const id = assetCanvasId(asset, studio.canvases);
		counts.set(id, (counts.get(id) ?? 0) + 1);
		latest.set(id, Math.max(latest.get(id) ?? 0, asset.createdAt));
		const cover = covers.get(id);
		if (asset.kind === "image" && (!cover || asset.createdAt > cover.createdAt)) covers.set(id, asset);
	}
	const conversations = [...studio.activeCanvases].sort((before, after) => Math.max(after.updatedAt, latest.get(after.id) ?? 0) - Math.max(before.updatedAt, latest.get(before.id) ?? 0));
	// Keep the open conversation visible even when it would fall under "更多".
	const openIndex = conversations.findIndex((canvas) => canvas.id === canvasId);
	const shown = showAll || openIndex >= visibleCount ? conversations : conversations.slice(0, visibleCount);
	const early = counts.get(ungroupedCanvasId) ?? 0;
	const row = (id: string, name: string, extra?: ReactNode, system = false) => {
		const active = studio.view === "canvas" && canvasId === id;
		const cover = covers.get(id);
		return <div key={id || "early"} className={`design-canvas-row${system ? " design-canvas-row-system" : ""}`} data-active={active || undefined}>
			<button type="button" className="design-canvas-row-main" aria-current={active ? "page" : undefined} onClick={() => onOpenCanvas(id)}>
				<span className="design-conversation-thumb" aria-hidden="true">{cover ? <img src={cover.url} alt="" loading="lazy" decoding="async" /> : <Icon name={system ? "archive" : "message"} size={13} />}</span>
				<span title={name}>{name}</span>
			</button>
			{extra}
		</div>;
	};
	return <aside className="design-sidebar" aria-label={uiI18n.t("shellContent:designNavigation")}>
		<header className="design-sidebar-title">
			<h1>{uiI18n.t("workspaceContent:studio")}</h1>
		</header>
		<nav className="design-canvases" aria-label={uiI18n.t("shellContent:create")}>
			<div className="design-canvas-row" data-active={studio.view === "home" || undefined}><button type="button" className="design-canvas-row-main" aria-current={studio.view === "home" ? "page" : undefined} onClick={studio.openGallery}><Icon name="squarePen" size={15} /><span>{uiI18n.t("shellContent:newChat")}</span></button></div>
			<div className="design-canvas-row" data-active={studio.view === "assets" || undefined}><button type="button" className="design-canvas-row-main" aria-current={studio.view === "assets" ? "page" : undefined} onClick={studio.openAssets}><Icon name="grid" size={15} /><span title={uiI18n.t("shellContent:browseFilterAndOrganizeAllWorksInAGrid")}>{uiI18n.t("shellContent:assetLibrary")}</span></button></div>
			<div className="design-canvas-row" data-active={studio.view === "archives" || undefined}><button ref={archivesButton} type="button" className="design-canvas-row-main" aria-current={studio.view === "archives" ? "page" : undefined} onClick={onOpenArchives}><Icon name="archive" size={15} /><span>{uiI18n.t("shellContent:archivedChats")}</span></button></div>
		</nav>
		<nav className="design-canvases" aria-label={uiI18n.t("shellContent:chats")}>
			<div className="design-sidebar-heading"><h2>{uiI18n.t("shellContent:chats")}</h2></div>
			{shown.map((canvas) => row(canvas.id, designCanvasLabel(canvas), <ConversationMenu canvas={canvas} archiveReason={studio.canvasArchiveReason(canvas.id)} onRename={() => setRenaming(canvas)} onArchive={() => { if (onArchive(canvas.id)) archivesButton.current?.focus(); }} onDelete={() => setRemoving(canvas)} />))}
			{conversations.length > shown.length && <button type="button" className="design-canvas-more" onClick={() => setShowAll(true)}>{uiI18n.t("shellContent:more")}</button>}
			{showAll && conversations.length > visibleCount && <button type="button" className="design-canvas-more" onClick={() => setShowAll(false)}>{uiI18n.t("shellContent:collapse")}</button>}
			{!conversations.length && !early && <p className="design-canvas-empty">{uiI18n.t("shellContent:sendTheFirstPromptInANewChatTo")}</p>}
			{early > 0 && row(ungroupedCanvasId, earlyName, undefined, true)}
		</nav>
		{renaming && <CanvasNameDialog title={uiI18n.t("shellContent:renameChat")} initial={renaming.name} confirmText={uiI18n.t("shellContent:saveName")} onConfirm={(name) => studio.renameCanvas(renaming.id, name)} onClose={() => setRenaming(undefined)} />}
		{removing && <ConfirmDialog title={uiI18n.t("shellContent:deleteChat")} description={uiI18n.t("shellMessages:deleteCanvas", { name: designCanvasLabel(removing), count: counts.get(removing.id) ?? 0, destination: earlyName })} confirmText={uiI18n.t("shellContent:deleteChat")} onConfirm={() => studio.deleteCanvas(removing.id)} onClose={() => setRemoving(undefined)} />}
	</aside>;
}
