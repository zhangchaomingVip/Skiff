import { useTranslation } from "../i18n/react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Icon } from "./Icon";

/**
 * Custom window title bar shown when the native frame is disabled
 * (`decorations: false`). The strip is the drag region; the three buttons
 * replicate minimize / maximize / close.
 *
 * `data-tauri-drag-region="deep"` is required: without the `deep` value Tauri
 * only starts a drag when the pointer target is the marked element itself, and
 * the spacer/controls children fill the whole strip. Buttons still block
 * dragging, and Tauri handles double-click maximize natively in `deep` mode,
 * so no React double-click handler is needed here.
 */
export function TitleBar({ nav }: { nav: ReactNode }) {
	const { t } = useTranslation(["shell", "common"]);
	// Browser previews do not expose a complete Tauri runtime. Keep the title
	// bar visible there while leaving native window controls available in Tauri.
	const win = (() => {
		try {
			return getCurrentWindow();
		} catch {
			return null;
		}
	})();
	const stop = (event: ReactMouseEvent) => event.stopPropagation();
	// Window commands reject outside a Tauri context (browser preview); ignore that.
	const run = (action: Promise<void>) => void action.catch(() => undefined);
	return (
		<div className="titlebar" data-tauri-drag-region="deep">
			{nav}
			<div className="titlebar-spacer" />
			<div className="titlebar-controls">
				<button className="titlebar-btn" type="button" onClick={() => { if (win) run(win.minimize()); }} onMouseDown={stop} aria-label={t("minimize")} title={t("minimize")}><Icon name="minimize" size={16} /></button>
				<button className="titlebar-btn" type="button" onClick={() => { if (win) run(win.toggleMaximize()); }} onMouseDown={stop} aria-label={t("maximize")} title={t("maximizeHint")}><Icon name="maximize" size={15} /></button>
				<button className="titlebar-btn titlebar-close" type="button" onClick={() => { if (win) run(win.close()); }} onMouseDown={stop} aria-label={t("common:close")} title={t("common:close")}><Icon name="close" size={16} /></button>
			</div>
		</div>
	);
}
