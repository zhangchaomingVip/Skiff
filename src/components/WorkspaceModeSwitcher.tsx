import type { WorkspaceMode } from "../workbench/workspaceMode";
import { useTranslation } from "../i18n/react";

/** The app's only mode switch: a segmented control in the title bar. The activity
 *  rail keeps its single job of picking a first-level view, so the two never light
 *  up side by side. Labels only: two words need no glyphs, and `</>` was also the old
 *  shortcuts icon. */
export function WorkspaceModeSwitcher({ mode, onChange }: { mode: WorkspaceMode; onChange: (mode: WorkspaceMode) => void }) {
	const { t } = useTranslation("shell");
	return <div className="workspace-mode-switcher" role="group" aria-label={t("mode")}>
		<button type="button" aria-label={t("codeWorkspace")} aria-pressed={mode === "code"} onClick={() => onChange("code")}><span>{t("code")}</span></button>
		<button type="button" aria-label={t("designWorkspace")} aria-pressed={mode === "design"} onClick={() => onChange("design")}><span>{t("design")}</span></button>
	</div>;
}
