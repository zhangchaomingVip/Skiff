import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import type { Project } from "../chat/workspace";
import { useProjectGitStatus } from "../workbench/useProjectGitStatus";
import { Icon } from "./Icon";

export function FileWorkspaceEmpty({ project, tool = "files" }: { project?: Project; tool?: "files" | "git" }) {
	useTranslation("shellContent");
	const git = useProjectGitStatus(project);
	const kind = git.status ? uiI18n.t("shellContent:gitProject") : git.local ? uiI18n.t("shellContent:localProject") : undefined;
	const diff = tool === "git";
	return <section className="file-workspace-empty" aria-label={uiI18n.t("shellContent:fileWorkspace")}>
		<div className="file-workspace-empty-icon" aria-hidden="true"><Icon name={diff ? "git" : "sailboat"} size={24} /></div>
		<h1>{project ? diff ? uiI18n.t("shellContent:viewChanges") : uiI18n.t("shellContent:openAFile") : uiI18n.t("shellContent:selectAProject")}</h1>
		<p>{project ? diff ? uiI18n.t("shellContent:selectAChangedFileOnTheLeftToView") : uiI18n.t("shellContent:selectAFileOnTheLeftToViewIts") : uiI18n.t("shellContent:selectAProjectOnTheLeftToBrowseIts")}</p>
		{project && <div className="file-workspace-project"><Icon name={git.status ? "git" : "folder"} size={14} /><span>{project.name}{kind && ` · ${kind}`}</span></div>}
	</section>;
}
