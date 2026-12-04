import { useContext } from "react";
import { ProjectChangesNavigationContext } from "../workbench/projectChangesNavigation";
import { projectRelativePath } from "../workbench/projectWorkbench";
import { toolActionLabel, type ToolActionSummary } from "../chat/toolRuns";
import { useTranslation } from "../i18n/react";
import { currentLanguage } from "../i18n/core";

/** Keep tool identifiers in diagnostics; the transcript presents actions and targets. */
export function ToolSummaryLabel({ label, actions, target, targetKind, plain = false }: { label: string; actions?: ToolActionSummary[]; target?: string; targetKind?: "file" | "command"; plain?: boolean }) {
	const { t } = useTranslation("tools");
	const navigation = useContext(ProjectChangesNavigationContext);
	const preview = targetKind === "command" ? target?.replace(/\s+/g, " ").trim() : target;
	const path = targetKind === "file" && target ? (navigation ? projectRelativePath(navigation.root, target) : undefined) ?? target : undefined;
	const separator = path ? Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1 : 0;
	return <>
		<span className="tool-summary">
			{plain || !actions ? label : actions.map((action, index) => <span className="tool-action" key={index}>{toolActionLabel(action, currentLanguage(), false)}{action.failures > 0 && <span className="tool-count">{t("failures", { count: action.failures })}</span>}</span>)}
		</span>
		{preview && preview !== label.replace(/\s+/g, " ").trim() && <span className={`tool-target${path ? " tool-target-file" : targetKind === "command" ? " tool-command-preview" : ""}`} title={target}>
			{path ? <><span className="tool-target-directory">{path.slice(0, separator)}</span><span className="tool-target-basename">{path.slice(separator)}</span></> : preview}
		</span>}
	</>;
}
