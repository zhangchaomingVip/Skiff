import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useState } from "react";
import { MAX_PROJECTS, type Project } from "../chat/workspace";
import { Icon } from "./Icon";
import { Button, Dialog } from "./ui";

export function ProjectRemovalChoices({ projects, count, selected, onChange, disabled = false }: { projects: Project[]; count: number; selected: string[]; onChange: (ids: string[]) => void; disabled?: boolean }) {
	useTranslation("interactionContent");
	return <fieldset className="project-removal-choices" disabled={disabled}>
		<legend>{uiI18n.t("interactionMessages:hideProjects", { limit: MAX_PROJECTS, count })}</legend>
		<p>{uiI18n.t("interactionContent:chatHistoryAndLocalFilesWillBeRetainedAdd")}</p>
		<div>{projects.map((project) => <label key={project.id} title={project.path}>
			<input type={count === 1 ? "radio" : "checkbox"} name="remove-project" checked={selected.includes(project.id)} disabled={!selected.includes(project.id) && selected.length >= count && count > 1} onChange={(event) => onChange(count === 1 ? [project.id] : event.target.checked ? [...selected, project.id] : selected.filter((id) => id !== project.id))} />
			<Icon name="folder" /><span><strong>{project.name}</strong><small>{project.path}</small></span>
		</label>)}</div>
	</fieldset>;
}

export function ProjectListLimit({ projects, onRemove }: { projects: Project[]; onRemove: (ids: string[]) => void }) {
	useTranslation("interactionContent");
	const [selected, setSelected] = useState<string[]>([]);
	const count = projects.length - MAX_PROJECTS;
	return <Dialog className="project-dialog" aria-label={uiI18n.t("interactionContent:organizeProjectList")} onClose={() => undefined}>
		<div className="dialog-heading"><h2>{uiI18n.t("interactionContent:organizeProjectList")}</h2></div>
		<ProjectRemovalChoices projects={projects} count={count} selected={selected} onChange={setSelected} />
		<div className="dialog-actions"><Button variant="primary" disabled={selected.length !== count} onClick={() => onRemove(selected)}>{uiI18n.t("interactionContent:hideSelectedProjects")}</Button></div>
	</Dialog>;
}
