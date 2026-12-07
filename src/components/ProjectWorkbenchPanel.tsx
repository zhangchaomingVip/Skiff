import { message as productMessage } from "../i18n/message";
import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { Project } from "../chat/workspace";
import { commitFiles, listDirectory, rollbackFiles, selectedChangeCounts, type DirectoryEntry, type DirectoryPage, type FileWorkbenchTab, type GitEntry, type PreviewMode } from "../workbench/projectWorkbench";
import { projectGitCache, useProjectGitStatus } from "../workbench/useProjectGitStatus";
import { Icon } from "./Icon";
import { FileTypeIcon } from "./FileTypeIcon";
import { Button, Dialog, IconButton, TextArea } from "./ui";
import { WorkbenchProjectPicker } from "./WorkbenchProjectPicker";
import { WorkbenchHeaderActions, WorkbenchHeaderActionsContext } from "./WorkbenchHeaderActions";
import { GitChanges } from "./GitChanges";
import { projectDiffCache } from "../workbench/projectDiffCache";
import { FileContextMenuProvider, useFileContextMenu } from "./FileContextMenu";
import { PROJECT_FILES_UPDATED, retainedFilePages } from "../workbench/projectFiles";
import { TreeExpansionActions } from "./TreeExpansionActions";

const fileGitLabels: Record<GitEntry["kind"], string> = { get modified() { return uiI18n.t("workspaceContent:modified"); }, get added() { return uiI18n.t("workspaceContent:added"); }, get untracked() { return uiI18n.t("workspaceContent:untracked"); }, get deleted() { return uiI18n.t("workspaceContent:deleted"); }, get renamed() { return uiI18n.t("workspaceContent:renamed"); }, get conflict() { return uiI18n.t("workspaceContent:conflicted"); } };

function TreeRow({ project, entry, gitKind, depth, expanded, page, loading, error, onToggle, onOpen }: { project: Project; entry: DirectoryEntry; gitKind?: GitEntry["kind"]; depth: number; expanded: boolean; page?: DirectoryPage; loading: boolean; error?: string; onToggle: (path: string) => void; onOpen: (project: Project, path: string, mode: PreviewMode) => void }) {
	useTranslation("workspaceContent");
	const directory = entry.kind === "directory";
	const openFileMenu = useFileContextMenu();
	return <>
		<button className="file-tree-row" data-git-kind={gitKind} aria-description={gitKind ? fileGitLabels[gitKind] : undefined} style={{ paddingLeft: `${10 + depth * 16}px` }} title={entry.path} onContextMenu={(event) => openFileMenu(event, entry.path)} onClick={() => directory ? onToggle(entry.path) : entry.kind === "file" && onOpen(project, entry.path, "file")}>
			<span className={`file-tree-chevron ${expanded ? "expanded" : ""}`}>{directory && <Icon name="chevron" />}</span>
			{directory ? <Icon name="folder" /> : entry.kind === "link" ? <Icon name="share" /> : <FileTypeIcon path={entry.name} />}
			<span>{entry.name}</span>
		</button>
		{directory && expanded && <div role="group">
			{loading && <p className="workbench-inline-state" style={{ paddingLeft: `${30 + depth * 16}px` }}>{uiI18n.t("workspaceContent:loading")}</p>}
			{error && <button className="workbench-inline-error" style={{ marginLeft: `${30 + depth * 16}px` }} onClick={() => onToggle(entry.path)}>{uiI18n.t("workspaceContent:couldNotLoadRetry")}</button>}
			{page?.entries.map((child) => <TreeNode key={child.path} project={project} entry={child} depth={depth + 1} onToggle={onToggle} onOpen={onOpen} />)}
			{page && !page.entries.length && <p className="workbench-inline-state" style={{ paddingLeft: `${30 + depth * 16}px` }}>{uiI18n.t("workspaceContent:emptyFolder")}</p>}
			{page?.truncated && <p className="workbench-inline-state warning" style={{ paddingLeft: `${30 + depth * 16}px` }}>{uiI18n.t("workspaceContent:showingTheFirst500Entries")}</p>}
		</div>}
	</>;
}

type TreeContextValue = { expanded: Set<string>; pages: Map<string, DirectoryPage>; loading: Set<string>; errors: Map<string, string>; gitKinds: Map<string, GitEntry["kind"]> };
const TreeContext = createContext<TreeContextValue>({ expanded: new Set(), pages: new Map(), loading: new Set(), errors: new Map(), gitKinds: new Map() });

function TreeNode({ project, entry, depth, onToggle, onOpen }: { project: Project; entry: DirectoryEntry; depth: number; onToggle: (path: string) => void; onOpen: (project: Project, path: string, mode: PreviewMode) => void }) {
	useTranslation("workspaceContent");
	const tree = useContext(TreeContext);
	return <TreeRow project={project} entry={entry} gitKind={entry.kind === "directory" ? undefined : tree.gitKinds.get(entry.path.replaceAll("\\", "/"))} depth={depth} expanded={tree.expanded.has(entry.path)} page={tree.pages.get(entry.path)} loading={tree.loading.has(entry.path)} error={tree.errors.get(entry.path)} onToggle={onToggle} onOpen={onOpen} />;
}

function FilePanel({ project, onOpen }: { project?: Project; onOpen: (project: Project, path: string, mode: PreviewMode) => void }) {
	useTranslation("workspaceContent");
	const { status } = useProjectGitStatus(project);
	const gitKinds = useMemo(() => new Map((status?.entries ?? []).map((entry) => [entry.path.replaceAll("\\", "/"), entry.kind])), [status?.entries]);
	const [pages, setPages] = useState(() => new Map(retainedFilePages));
	const [expandedByProject, setExpandedByProject] = useState<Record<string, string[]>>(() => ({ ...retainedExpandedProjects }));
	const [loading, setLoading] = useState(() => new Set<string>());
	const [errors, setErrors] = useState(() => new Map<string, string>());
	const requests = useRef(new Map<string, number>());
	const expansion = useRef(0);
	const [expandingAll, setExpandingAll] = useState(false);
	const prefix = `${project?.id ?? "none"}:`;
	const key = useCallback((path: string) => `${prefix}${path}`, [prefix]);
	const expanded = useMemo(() => new Set(expandedByProject[project?.id ?? ""] ?? []), [expandedByProject, project?.id]);
	const projectPages = useMemo(() => new Map(Array.from(pages).filter(([item]) => item.startsWith(prefix)).map(([item, page]) => [item.slice(prefix.length), page])), [pages, prefix]);
	const projectLoading = useMemo(() => new Set(Array.from(loading).filter((item) => item.startsWith(prefix)).map((item) => item.slice(prefix.length))), [loading, prefix]);
	const projectErrors = useMemo(() => new Map(Array.from(errors).filter(([item]) => item.startsWith(prefix)).map(([item, error]) => [item.slice(prefix.length), error])), [errors, prefix]);

	const load = useCallback(async (path: string, force = false) => {
		if (!project) return;
		if (!force && pages.has(key(path))) return pages.get(key(path));
		const requestKey = key(path);
		const ticket = (requests.current.get(requestKey) ?? 0) + 1;
		requests.current.set(requestKey, ticket);
		setLoading((current) => new Set(current).add(requestKey));
		setErrors((current) => { const next = new Map(current); next.delete(requestKey); return next; });
		try {
			const page = await listDirectory(project.path, path);
			if (requests.current.get(requestKey) !== ticket) return;
			setPages((current) => { const next = new Map(current).set(requestKey, page); retainedFilePages.clear(); for (const item of next) retainedFilePages.set(...item); return next; });
			return page;
		} catch (error) {
			if (requests.current.get(requestKey) === ticket) setErrors((current) => new Map(current).set(requestKey, String(error)));
		} finally {
			if (requests.current.get(requestKey) === ticket) setLoading((current) => { const next = new Set(current); next.delete(requestKey); return next; });
		}
	}, [key, pages, project]);

	useEffect(() => { if (project) for (const path of ["", ...expanded]) void load(path); }, [project?.id]);
	useEffect(() => {
		setExpandingAll(false);
		return () => { expansion.current++; };
	}, [project?.id]);
	const stopExpanding = () => { expansion.current++; setExpandingAll(false); };
	useEffect(() => {
		const invalidate = (event: Event) => {
			const projectId = (event as CustomEvent<string>).detail;
			if (projectId === project?.id) stopExpanding();
			const changedPrefix = `${projectId}:`;
			for (const [key, ticket] of requests.current) if (key.startsWith(changedPrefix)) requests.current.set(key, ticket + 1);
			setPages((current) => new Map(Array.from(current).filter(([item]) => !item.startsWith(changedPrefix))));
			setLoading((current) => new Set(Array.from(current).filter((item) => !item.startsWith(changedPrefix))));
			setErrors((current) => new Map(Array.from(current).filter(([item]) => !item.startsWith(changedPrefix))));
			if (projectId === project?.id) for (const path of ["", ...expanded]) void load(path, true);
		};
		window.addEventListener(PROJECT_FILES_UPDATED, invalidate);
		return () => window.removeEventListener(PROJECT_FILES_UPDATED, invalidate);
	}, [project?.id, prefix, expanded, load]);
	const toggle = (path: string) => {
		if (!project) return;
		stopExpanding();
		const wasOpen = expanded.has(path);
		setExpandedByProject((current) => { const next = { ...current, [project.id]: wasOpen ? (current[project.id] ?? []).filter((item) => item !== path) : [...(current[project.id] ?? []), path] }; Object.assign(retainedExpandedProjects, next); return next; });
		if (!wasOpen) void load(path, projectErrors.has(path));
	};
	const refresh = () => {
		if (!project) return;
		stopExpanding();
		setPages((current) => { const next = new Map(Array.from(current).filter(([item]) => !item.startsWith(prefix))); retainedFilePages.clear(); for (const item of next) retainedFilePages.set(...item); return next; });
		for (const path of ["", ...expanded]) void load(path, true);
		void projectGitCache.refreshChanged(project.path);
	};
	const expandAll = async () => {
		if (!project || expandingAll) return;
		const ticket = ++expansion.current;
		setExpandingAll(true);
		const queue = [""];
		const visited = new Set(queue);
		try {
			for (let index = 0; index < queue.length && ticket === expansion.current; index++) {
				const path = queue[index];
				if (path) setExpandedByProject((current) => {
					const paths = current[project.id] ?? [];
					const next = { ...current, [project.id]: paths.includes(path) ? paths : [...paths, path] };
					retainedExpandedProjects[project.id] = next[project.id];
					return next;
				});
				const page = await load(path);
				if (ticket !== expansion.current) break;
				for (const entry of page?.entries ?? []) if (entry.kind === "directory" && !visited.has(entry.path)) {
					visited.add(entry.path);
					queue.push(entry.path);
				}
			}
		} finally { if (ticket === expansion.current) setExpandingAll(false); }
	};
	const collapseAll = () => {
		stopExpanding();
		if (project) setExpandedByProject((current) => { const next = { ...current, [project.id]: [] }; retainedExpandedProjects[project.id] = []; return next; });
	};
	const tree = useMemo(() => ({ expanded, pages: projectPages, loading: projectLoading, errors: projectErrors, gitKinds }), [expanded, projectPages, projectLoading, projectErrors, gitKinds]);
	const root = projectPages.get("");
	return <section className="workbench-section file-panel" aria-label={uiI18n.t("workspaceContent:projectFiles")}>
		<WorkbenchHeaderActions tool="files"><TreeExpansionActions disabled={!project} expanding={expandingAll} onExpand={() => void expandAll()} onCollapse={collapseAll} /><IconButton size="compact" variant="ghost" aria-label={uiI18n.t("workspaceContent:refreshFileTree")} title={uiI18n.t("workspaceContent:refreshFileTree")} onClick={refresh}><Icon name="refresh" /></IconButton></WorkbenchHeaderActions>
		{!project ? <div className="workbench-empty">{uiI18n.t("workspaceContent:selectAProjectToBrowseFiles")}</div> : <div className="file-tree" role="tree" aria-label={uiI18n.t("details:fileTree", { name: project.name })} ref={(node) => { if (node && node.dataset.project !== project.id) { node.dataset.project = project.id; node.scrollTop = retainedFileScroll.get(project.id) ?? 0; } }} onScroll={(event) => retainedFileScroll.set(project.id, event.currentTarget.scrollTop)}>
			{projectLoading.has("") && !root && <div className="workbench-empty">{uiI18n.t("workspaceContent:loadingFiles")}</div>}
			{projectErrors.has("") && <div className="workbench-empty error"><p>{projectErrors.get("")}</p><Button size="compact" onClick={() => void load("", true)}>{uiI18n.t("workspaceContent:retry")}</Button></div>}
			<TreeContext.Provider value={tree}>{root?.entries.map((entry) => <TreeNode key={entry.path} project={project} entry={entry} depth={0} onToggle={toggle} onOpen={onOpen} />)}</TreeContext.Provider>
			{root && !root.entries.length && <div className="workbench-empty">{uiI18n.t("workspaceContent:projectDirectoryIsEmpty")}</div>}
			{root?.truncated && <p className="workbench-limit">{uiI18n.t("workspaceContent:tooManyEntriesShowingTheFirst500")}</p>}
		</div>}
	</section>;
}

// The drawer and desktop panel intentionally unmount while closed. These
// run-lifetime caches keep browsing context without writing it into workspace v1.
const retainedExpandedProjects: Record<string, string[]> = {};
const retainedFileScroll = new Map<string, number>();
const retainedGitDrafts: Record<string, string> = {};
const retainedGitSelections = new Map<string, { version: string; paths: string[] }>();

function GitPanel({ project, onOpen, onMutated }: { project?: Project; onOpen: (project: Project, path: string, mode: PreviewMode) => void; onMutated: () => void }) {
	useTranslation("workspaceContent");
	const { status, loading, local, error: readError } = useProjectGitStatus(project);
	const [writeError, setWriteError] = useState<string>();
	const error = writeError ?? readError;
	const [selected, setSelected] = useState<string[]>([]);
	const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...retainedGitDrafts }));
	const [writing, setWriting] = useState(false);
	const [writeProgress, setWriteProgress] = useState<string>();
	const [notice, setNotice] = useState<string>();
	const [confirmRollback, setConfirmRollback] = useState(false);
	const [pushConfirmation, setPushConfirmation] = useState<true>();
	const draftKey = `${project?.id ?? ""}:${status?.repositoryRoot ?? ""}`;
	const message = drafts[draftKey] ?? "";
	const refresh = () => project ? projectGitCache.refresh(project.path) : Promise.resolve();
	useEffect(() => {
		const retained = retainedGitSelections.get(draftKey);
		setSelected(status && retained?.version === status.version ? retained.paths : []);
		if (retained?.version !== status?.version) retainedGitSelections.delete(draftKey);
	}, [draftKey, status?.version]);
	useEffect(() => { setWriteError(undefined); setNotice(undefined); setConfirmRollback(false); }, [project?.id]);
	useEffect(() => { setPushConfirmation(undefined); }, [project?.id, status?.version, status?.branch, status?.upstream]);
	const select = (paths: string[]) => {
		setSelected(paths);
		if (status) retainedGitSelections.set(draftKey, { version: status.version, paths });
	};
	const counts = selectedChangeCounts(status?.entries ?? [], selected);
	const commit = async (push = false) => {
		if (!project || !status || !selected.length || !message.trim() || writing || loading || status.operation) return;
		setWriting(true); setWriteProgress(productMessage("workspaceContent:validating")); setNotice(undefined); setWriteError(undefined); projectGitCache.pause(project.path, true);
		try {
			const result = await commitFiles(project.path, selected, message, status.version, push, (progress) => {
				setWriteProgress(progress.stage === "checking" ? productMessage("workspaceContent:validating") : progress.stage === "committed" ? productMessage("details:committed", { commit: progress.commit ?? '' }) : productMessage("details:pushing", { commit: progress.commit ?? '' }));
			});
			setWriteProgress(undefined);
			projectDiffCache.invalidateRoot(project.path);
			if (result.pushError) setWriteError(productMessage("details:pushFailed", { commit: result.commit ?? "", detail: result.pushError }));
			else setNotice(result.pushed ? productMessage("details:pushed", { commit: result.commit ?? "" }) : productMessage("details:localCommit", { commit: result.commit ?? "" }));
			setDrafts((current) => { const next = { ...current, [draftKey]: "" }; retainedGitDrafts[draftKey] = ""; return next; }); retainedGitSelections.delete(draftKey); setSelected([]); onMutated(); await refresh();
		} catch (reason) { setWriteProgress(undefined); setWriteError(String(reason)); await refresh(); }
		finally { projectGitCache.pause(project.path, false); setWriting(false); setWriteProgress(undefined); }
	};
	const rollbackTargets = status?.entries.filter((entry) => selected.includes(entry.path) && entry.rollbackable) ?? [];
	const rollback = async () => {
		if (!project || !status || !rollbackTargets.length) return;
		setWriting(true); setWriteProgress(productMessage("workspaceContent:restoringSelectedFiles")); setNotice(undefined); setWriteError(undefined); projectGitCache.pause(project.path, true);
		try {
			await rollbackFiles(project.path, rollbackTargets.flatMap((entry) => [entry.path, ...(entry.oldPath ? [entry.oldPath] : [])]), status.version);
			projectDiffCache.invalidateRoot(project.path);
			setNotice(productMessage("details:restored", { count: rollbackTargets.length })); retainedGitSelections.delete(draftKey); setSelected([]); onMutated(); await refresh();
		} catch (reason) { setWriteError(String(reason)); await refresh(); }
		finally { projectGitCache.pause(project.path, false); setWriting(false); setWriteProgress(undefined); }
	};
	return <section className="workbench-section git-panel" aria-label={uiI18n.t("workspaceContent:gitChanges")}>
		<WorkbenchHeaderActions tool="git"><IconButton size="compact" variant="ghost" aria-label={uiI18n.t("workspaceContent:refreshGitStatus")} title={uiI18n.t("workspaceContent:refreshGitStatus")} onClick={() => { setWriteError(undefined); void refresh(); }} disabled={loading || writing}><Icon name="refresh" /></IconButton></WorkbenchHeaderActions>
		{!project ? <div className="workbench-empty">{uiI18n.t("workspaceContent:selectAProjectToSeeGitChanges")}</div> : <>
			{status && <div className="git-repository" title={status.repositoryRoot}><Icon name="git" /><strong title={status.branch}>{status.branch}</strong>{status.head && <code>{status.head.slice(0, 8)}</code>}{status.scope && <small title={uiI18n.t("details:scope", { scope: status.scope })}>{uiI18n.t("details:scope", { scope: status.scope })}</small>}</div>}
			{local && <div className="workbench-empty git-local-project" role="status"><span><Icon name="laptop" size={20} />{uiI18n.t("workspaceContent:local")}</span><p>{uiI18n.t("workspaceContent:localProject")}</p></div>}
			{status?.operation && <div className="workbench-banner warning">{uiI18n.t("details:gitBusy", { operation: status.operation })}</div>}
			{error && <div className="workbench-banner error" role="alert">{renderMessage(error)}</div>}
			{notice && <div className="workbench-banner success" role="status">{renderMessage(notice)}</div>}
			{loading && !status && !local ? <div className="workbench-empty">{uiI18n.t("workspaceContent:loadingGitStatus")}</div> : status && <GitChanges key={draftKey} cacheKey={draftKey} entries={status.entries} selected={selected} writing={writing} onSelect={select} onOpen={(entry) => onOpen(project, entry.path, "diff")} />}
			{status && <div className="git-commit-box">
				<div className="git-commit-selection">
					<div className="git-commit-summary"><span className="git-selected-count">{uiI18n.t("details:filesSelected", { count: selected.length })}</span><Button className="git-rollback-button" size="compact" variant="ghost" disabled={!rollbackTargets.length || writing || !!status.operation} onClick={() => setConfirmRollback(true)}>{uiI18n.t("workspaceContent:restoreSelected")}</Button></div>
					<div className="git-change-counts" aria-label={uiI18n.t("workspaceContent:selectedFileCountsByType")} aria-live="polite">{Object.entries(counts).filter(([, count]) => count > 0).map(([kind, count]) => <span key={kind} data-kind={kind}>{count} {uiI18n.t(`workspaceContent:${kind as keyof typeof counts}`)}</span>)}</div>
				</div>
				<TextArea aria-label={uiI18n.t("workspaceContent:commitMessage")} rows={5} placeholder={uiI18n.t("workspaceContent:commitPlaceholder")} disabled={writing} value={message} onChange={(event) => setDrafts((current) => { const next = { ...current, [draftKey]: event.target.value }; retainedGitDrafts[draftKey] = event.target.value; return next; })} onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); void commit(); } }} />
				<div className="git-commit-actions"><Button size="compact" variant="primary" disabled={writing || loading || !selected.length || !message.trim() || !!status.operation} onClick={() => void commit()}>{uiI18n.t("workspaceContent:commit")}</Button><Button size="compact" disabled={writing || loading || !selected.length || !message.trim() || !!status.operation} title={uiI18n.t("workspaceContent:commitSelectedFilesAndPushTheCurrentBranchTo")} onClick={() => setPushConfirmation(true)}>{uiI18n.t("workspaceContent:commitAndPush")}</Button></div>
				{writing && writeProgress && <span className="muted" role="status" aria-live="polite" aria-atomic="true">{renderMessage(writeProgress)}</span>}
			</div>}
		</>}
		{confirmRollback && <Dialog className="project-dialog" aria-label={uiI18n.t("workspaceContent:restoreSelectedFiles")} onClose={() => setConfirmRollback(false)}><div className="dialog-heading"><h2>{uiI18n.t("workspaceContent:restoreToCurrentHead")}</h2><IconButton aria-label={uiI18n.t("workspaceContent:close")} onClick={() => setConfirmRollback(false)}><Icon name="close" /></IconButton></div><p>{uiI18n.t("details:rollbackConfirmation", { project: project?.name ?? "", paths: rollbackTargets.map((entry) => entry.path).join(", ") })}</p><div className="dialog-actions"><Button onClick={() => setConfirmRollback(false)}>{uiI18n.t("workspaceContent:cancel")}</Button><Button variant="danger" onClick={() => { setConfirmRollback(false); void rollback(); }}>{uiI18n.t("workspaceContent:confirmRestore")}</Button></div></Dialog>}
		{pushConfirmation && status && <Dialog className="project-dialog git-push-dialog" aria-label={uiI18n.t("workspaceContent:pushCommit")} onClose={() => setPushConfirmation(undefined)}>
			<div className="dialog-heading"><div className="git-push-heading"><span className="git-push-symbol"><Icon name="upload" size={20} /></span><div><h2>{uiI18n.t("workspaceContent:pushCommit")}</h2><p className="git-push-project">{project?.name}</p></div></div><IconButton size="compact" variant="ghost" aria-label={uiI18n.t("workspaceContent:close")} onClick={() => setPushConfirmation(undefined)}><Icon name="close" /></IconButton></div>
			<div className="info-card git-path-indicator" aria-label={uiI18n.t("workspaceContent:pushDestination")}>
				<span className="git-path-endpoint" title={status.branch}><Icon name="git" /><span>{status.branch}</span></span>
				<span className="git-path-arrow" aria-hidden="true">→</span>
				<span className="git-path-endpoint" title={status.upstream || uiI18n.t("workspaceContent:noRemoteUpstreamConfigured")}><Icon name="share" /><span>{status.upstream || uiI18n.t("workspaceContent:noRemoteUpstreamConfigured")}</span></span>
			</div>
			<p className="git-push-summary">{uiI18n.t("details:pushConfirmation", { count: selected.length })}</p>
			<div className="dialog-actions"><Button onClick={() => setPushConfirmation(undefined)}>{uiI18n.t("workspaceContent:cancel")}</Button><Button variant="primary" disabled={writing || loading || !selected.length || !message.trim() || !!status.operation} onClick={() => { setPushConfirmation(undefined); void commit(true); }}>{uiI18n.t("workspaceContent:push")}</Button></div>
		</Dialog>}
	</section>;
}

export function ProjectWorkbenchPanel({ tool, onSelectTab, projects, project, following, onSelectProject, onFollow, onAddProject, onOpen, onMutated, history }: { history?: ReactNode; tool: FileWorkbenchTab; onSelectTab: (tool: FileWorkbenchTab) => void; projects: Project[]; project?: Project; following: boolean; onSelectProject: (id: string) => void; onFollow: () => void; onAddProject: () => void; onOpen: (project: Project, path: string, mode: PreviewMode) => void; onMutated: () => void }) {
	useTranslation("workspaceContent");
	const id = useId();
	const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null);
	const tabs = [{ id: "files", label: uiI18n.t("workspaceContent:files") }, { id: "git", label: uiI18n.t("workspaceContent:commit") }, { id: "git-tree", label: uiI18n.t("workspaceContent:gitTree") }] as const;
	return <aside className="workbench-panel">
		<FileContextMenuProvider root={project?.path} scope={tool}>
		<WorkbenchHeaderActionsContext.Provider value={{ target: actionsTarget, tool }}>
		<header className="workbench-header">
			<WorkbenchProjectPicker projects={projects} project={project} following={following} onSelect={onSelectProject} onFollow={onFollow} onAdd={onAddProject} />
			<div className="workbench-header-actions" ref={setActionsTarget} />
		</header>
		<div className="workbench-content">
			<div className="workbench-tabs" role="tablist" aria-label={uiI18n.t("workspaceContent:projectFilesAndCommits")}>{tabs.map((tab, index) => <button key={tab.id} type="button" id={`${id}-tab-${tab.id}`} role="tab" aria-selected={tool === tab.id} aria-controls={`${id}-panel-${tab.id}`} tabIndex={tool === tab.id ? 0 : -1} onClick={() => onSelectTab(tab.id)} onKeyDown={(event) => {
				if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
				event.preventDefault();
				const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
				onSelectTab(tabs[next].id);
				document.getElementById(`${id}-tab-${tabs[next].id}`)?.focus();
			}}>{tab.label}</button>)}</div>
			<div className="workbench-tool-slot" role="tabpanel" id={`${id}-panel-files`} aria-labelledby={`${id}-tab-files`} hidden={tool !== "files"}><FilePanel project={project} onOpen={onOpen} /></div>
			<div className="workbench-tool-slot" role="tabpanel" id={`${id}-panel-git`} aria-labelledby={`${id}-tab-git`} hidden={tool !== "git"}><GitPanel key={project?.id} project={project} onOpen={onOpen} onMutated={onMutated} /></div>
			<div className="workbench-tool-slot" role="tabpanel" id={`${id}-panel-git-tree`} aria-labelledby={`${id}-tab-git-tree`} hidden={tool !== "git-tree"}>{history}</div>
		</div>
		</WorkbenchHeaderActionsContext.Provider>
		</FileContextMenuProvider>
	</aside>;
}
