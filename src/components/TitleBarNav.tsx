import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { IconButton } from "./ui";
import { isMacPlatform } from "./settingsNavigation";

/** The corner box is as wide as the activity rail: its little panel button sits
 *  on the same axis as the tools below and stays put when the sidebar collapses,
 *  the way Codex keeps its toggle in the window corner. */
export function TitleBarNav({ children, sidebarOpen, onToggleSidebar }: { children?: ReactNode; sidebarOpen: boolean; onToggleSidebar: () => void }) {
	const hint = `${sidebarOpen ? "收起" : "展开"}侧栏（${isMacPlatform() ? "Cmd" : "Ctrl"}+B）`;
	return <nav className="titlebar-nav" aria-label="应用栏">
		<div className="titlebar-mark">
			<IconButton size="compact" variant="ghost" className="sidebar-toggle" onMouseDown={(event) => event.stopPropagation()} onClick={onToggleSidebar} aria-label="切换侧栏" aria-expanded={sidebarOpen} title={hint}><Icon name="panel" size={16} /></IconButton>
		</div>
		{children}
	</nav>;
}
