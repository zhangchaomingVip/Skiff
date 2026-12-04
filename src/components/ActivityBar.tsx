import { Icon, type IconName } from "./Icon";
import { Tooltip } from "./ui";
import { isFileWorkbenchTab, type GenerationTool, type WorkbenchTool } from "../workbench/projectWorkbench";
import type { WorkspaceMode } from "../workbench/workspaceMode";
import { isMacPlatform } from "./settingsNavigation";
import { useTranslation } from "../i18n/react";

// The file tool uses a tree glyph: the plain and open folders belong to project rows
// in the sidebar, and the old stacked-pages glyph read as "copy". File browsing,
// commits and history share the file panel.
const tools: Array<{ id: "chats" | "files" | GenerationTool; labelKey: "chats" | "files" | "images" | "videos"; icon: IconName }> = [
	{ id: "chats", labelKey: "chats", icon: "chatBubble" },
	{ id: "files", labelKey: "files", icon: "folderTree" },
	{ id: "image-generation", labelKey: "images", icon: "imageSpark" },
	{ id: "video-generation", labelKey: "videos", icon: "video" },
];

export function ActivityBar({ mode, active, panelOpen, settingsOpen = false, onSelect, onOpenSettings }: { mode: WorkspaceMode; active: WorkbenchTool; panelOpen: boolean; settingsOpen?: boolean; onSelect: (tool: WorkbenchTool) => void; onOpenSettings: () => void }) {
	const { t } = useTranslation(["shell", "common"]);
	const modifier = isMacPlatform() ? "Cmd" : "Ctrl";
	const selected = isFileWorkbenchTab(active) ? "files" : active;
	// While settings own the workspace only the gear is current; no tool behind it lights up.
	const toolOpen = (id: string) => !settingsOpen && selected === id && panelOpen;
	// The pressed state means "this tool is open", so a collapsed panel clears it; the
	// hint opens sideways because the narrow rail has no room for a bubble underneath.
	// Preferences anchor to the foot of the rail, always reachable even when the panel is closed.
	// Only one thing here can ever look selected: the mode lives in the title bar.
	return <nav className="activity-bar" aria-label={t("tools")}>
		{tools.filter((tool) => mode === "code" ? tool.id === "chats" || tool.id === "files" : tool.id === "image-generation" || tool.id === "video-generation").map((tool) => <Tooltip key={tool.id} text={toolOpen(tool.id) ? t("collapseSidebar", { modifier }) : t(tool.labelKey)} side="right"><button className="activity-button" aria-label={t(tool.labelKey)} aria-current={!settingsOpen && selected === tool.id ? "page" : undefined} aria-pressed={toolOpen(tool.id)} aria-expanded={toolOpen(tool.id)} onClick={() => onSelect(tool.id)}><Icon name={tool.icon} size={18} /></button></Tooltip>)}
		<div className="activity-footer"><Tooltip text={t("settingsShortcut", { modifier })} side="right"><button className="activity-button settings-trigger" aria-label={t("common:settings")} aria-pressed={settingsOpen} onClick={onOpenSettings}><Icon name="settings" size={18} /></button></Tooltip></div>
	</nav>;
}
