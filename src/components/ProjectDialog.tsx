import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Dialog, IconButton, Input, Button } from "./ui";
import { useRef, useState, type FormEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Icon } from "./Icon";
import { MAX_PROJECTS, projectPathKey, type Project } from "../chat/workspace";
import { ProjectRemovalChoices } from "./ProjectListLimit";

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export function ProjectDialog({ projects = [], hidden = [], onAdd, onRestore, onClose }: {
	projects?: Project[];
	/** Projects removed from the list; their chats and session files are still there. */
	hidden?: Array<Project & { chatCount: number }>;
	onAdd: (path: string, name?: string, removeIds?: string[]) => Promise<void>;
	onRestore?: (id: string) => void;
	onClose: () => void;
}) {
	useTranslation("interactionContent");
	const inputRef = useRef<HTMLInputElement>(null);
	const [name, setName] = useState("");
	const [folder, setFolder] = useState("");
	const [error, setError] = useState<{ kind: "folder" | "raw"; detail: string }>();
	const [pending, setPending] = useState(false);
	const [browsing, setBrowsing] = useState(false);
	const [removeIds, setRemoveIds] = useState<string[]>([]);
	const existing = projects.some((project) => folder && projectPathKey(project.path) === projectPathKey(folder));
	const removeCount = existing ? 0 : Math.max(0, projects.length - MAX_PROJECTS + 1);
	// Remember the name we filled in from a folder, so picking another folder
	// updates it while a name typed by the user survives.
	const autoName = useRef("");
	const pickFolder = async () => {
		if (pending || browsing) return;
		setBrowsing(true);
		try {
			const selected = await open({ directory: true, multiple: false, title: uiI18n.t("interactionContent:chooseSourceFolder") }) as string | null;
			if (!selected) return;
			const base = folderName(selected);
			setName((current) => current.trim() && current !== autoName.current ? current : base);
			autoName.current = base;
			setFolder(selected);
			setError(undefined);
		} catch (e) { setError({ kind: "folder", detail: String(e) }); }
		finally { setBrowsing(false); }
	};
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (pending || !folder || (removeCount > 0 && removeIds.length !== removeCount)) return;
		setPending(true);
		try { await onAdd(folder, name, removeCount ? removeIds : []); onClose(); } catch (e) { setError({ kind: "raw", detail: String(e) }); setPending(false); }
	};
	return <Dialog onClose={onClose} pending={pending} initialFocus={inputRef} className="project-dialog" aria-labelledby="project-dialog-title" >
		<form onSubmit={(event) => void submit(event)}>
			<div className="dialog-heading"><h2 id="project-dialog-title">{uiI18n.t("interactionContent:createProject")}</h2><IconButton type="button" onClick={onClose} disabled={pending} aria-label={uiI18n.t("interactionContent:close")}><Icon name="close" /></IconButton></div>
			<div className="project-name-field">
				<Icon name="folder" size={20} />
				<span className="project-name-divider" aria-hidden="true" />
				<Input ref={inputRef} aria-label={uiI18n.t("interactionContent:projectName")} autoFocus maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder={uiI18n.t("interactionContent:projectName")} disabled={pending} />
			</div>
			<div className="project-source">
				<span className="project-source-label" id="project-source-label">{uiI18n.t("interactionContent:sourceFolder")}</span>
				<div className={`project-source-card ${folder ? "selected" : ""}`} role="group" aria-labelledby="project-source-label">
					{folder
						? <div className="project-source-selected">
							<Icon name="folder" size={16} />
							<span title={folder}>{folder}</span>
							<Button type="button" variant="ghost" size="compact" aria-label={uiI18n.t("interactionContent:changeSourceFolder")} onClick={() => void pickFolder()} disabled={pending}>{uiI18n.t("interactionContent:change")}</Button>
						</div>
						: <>
							<button type="button" className="project-source-pick" onClick={() => void pickFolder()} disabled={pending}>{uiI18n.t("interactionContent:addAFolderOnThisComputer")}<Icon name="chevron" size={14} /></button>
							<Button type="button" className="project-source-add" size="compact" aria-label={uiI18n.t("interactionContent:addSourceFolder")} loading={browsing} onClick={() => void pickFolder()} disabled={pending}><Icon name="folderPlus" size={16} />{uiI18n.t("interactionContent:add")}</Button>
						</>}
				</div>
				{error && <span className="ui-field-help" role="alert">{error.kind === "folder" ? uiI18n.t("interactionMessages:folderError", { detail: error.detail }) : error.detail}</span>}
			</div>
			{!!hidden.length && <section className="project-hidden" aria-label={uiI18n.t("interactionContent:hiddenProjects")}>
				<h3>{uiI18n.t("interactionContent:hiddenProjects")}<span className="project-hidden-count">{hidden.length}</span></h3>
				<p>{uiI18n.t("interactionContent:chatHistoryAndLocalFilesWereRetainedRestoringReturns")}</p>
				<ul>
					{hidden.map((project) => {
						const atLimit = projects.length >= MAX_PROJECTS;
						return <li key={project.id}>
							<div className="project-hidden-info" title={project.path}>
								<Icon name="folder" size={16} />
								<span><strong>{project.name}</strong><small>{project.path}</small></span>
							</div>
							<Button type="button" size="compact" disabled={pending || atLimit} title={atLimit ? uiI18n.t("interactionMessages:projectLimit", { limit: MAX_PROJECTS }) : uiI18n.t("interactionMessages:restoreProject", { name: project.name })} onClick={() => { onRestore?.(project.id); onClose(); }}>{uiI18n.t("interactionContent:restore")}{project.chatCount ? uiI18n.t("interactionMessages:chats", { count: project.chatCount }) : ""}</Button>
						</li>;
					})}
				</ul>
			</section>}
			{removeCount > 0 && <ProjectRemovalChoices projects={projects} count={removeCount} selected={removeIds} onChange={setRemoveIds} disabled={pending} />}
			<div className="dialog-actions"><Button variant="ghost" onClick={onClose} disabled={pending}>{uiI18n.t("interactionContent:cancel")}</Button><Button type="submit" variant="primary" size="primary" loading={pending} disabled={!folder || (removeCount > 0 && removeIds.length !== removeCount)}>{pending ? uiI18n.t("interactionContent:creating") : removeCount ? uiI18n.t("interactionContent:hideSelectedAndCreateProject") : uiI18n.t("interactionContent:createProject")}</Button></div>
		</form>
	</Dialog>;
}
