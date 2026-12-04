import { renderMessage } from "../i18n/message";
import { displayDate } from "../i18n/displayFormat";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Project } from "../chat/workspace";
import { layoutCommitGraph, readCommitDiff, readGitCommit, type CommitDetail, type CommitFile, type GraphRow, type HistoryCommit, type HistoryRef } from "../workbench/gitHistory";
import type { GitHistoryState } from "../workbench/useGitHistory";
import type { DiffPreview } from "../workbench/projectWorkbench";
import { Icon } from "./Icon";
import { Button, IconButton, Input } from "./ui";
import { CopyButton } from "./CopyButton";
import { DiffText } from "./ProjectPreview";
import { GitLogColumns } from "./GitLogColumns";
import { WorkbenchHeaderActions } from "./WorkbenchHeaderActions";
import { ResizeSeparator } from "./ResizeSeparator";
import { TreeExpansionActions } from "./TreeExpansionActions";
import "./git-tree.css";

const commitDateFormat = { format: (date: Date) => displayDate(date, { month: "short", day: "numeric" }) };

function UpdateProjectButton({ history }: { history: GitHistoryState }) {
	useTranslation("workspaceContent");
	return <IconButton className="git-update-project" size="compact" variant="ghost" aria-label={uiI18n.t("workspaceContent:updateProject")} title={`Update Project\n${history.updateTitle}`} loading={history.updating} disabled={!history.canUpdate || history.loading} onClick={() => void history.update()}>{!history.updating && <Icon name="updateProject" />}</IconButton>;
}

export function GitBranches({ history, onSelect }: { history: GitHistoryState; onSelect: (reference: string) => void }) {
	useTranslation("workspaceContent");
	const [query, setQuery] = useState("");
	const refs = history.data?.refs ?? [];
	const filtered = refs.filter((ref) => ref.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
	const row = (ref: HistoryRef) => <button key={ref.name} className="git-ref-row" aria-pressed={history.reference === ref.name} onClick={() => onSelect(ref.name)} title={ref.name}><Icon name={ref.kind === "tag" ? "flag" : "git"} /><span>{ref.label}</span>{ref.name === `refs/heads/${history.data?.branch}` && <small>{uiI18n.t("workspaceContent:current")}</small>}</button>;
	return <section className="workbench-section git-branches" aria-label={uiI18n.t("workspaceContent:branchTree")}>
		<WorkbenchHeaderActions tool="git-tree"><UpdateProjectButton history={history} /></WorkbenchHeaderActions>
		<div className="git-tree-search"><Icon name="search" /><Input appearance="plain" aria-label={uiI18n.t("workspaceContent:searchBranchesOrTags")} placeholder={uiI18n.t("workspaceContent:branchOrTag")} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
		<div className="git-ref-list">
			<button className="git-ref-row" aria-pressed={!history.reference} onClick={() => onSelect("")}><Icon name="git" /><span>{uiI18n.t("workspaceContent:allBranches")}</span></button>
			<button className="git-ref-row" aria-pressed={history.reference === "HEAD"} onClick={() => onSelect("HEAD")}><Icon name="target" /><span>{uiI18n.t("workspaceContent:headCurrentCommit")}</span></button>
			{([ ["local", uiI18n.t("workspaceContent:localBranches")], ["remote", uiI18n.t("workspaceContent:remoteBranches")], ["tag", uiI18n.t("workspaceContent:tags")] ] as const).map(([kind, label]) => <details className="git-ref-group" key={kind} open>
				<summary><Icon name="chevron" /><span>{label}</span><small>{filtered.filter((ref) => ref.kind === kind).length}</small></summary>
				{kind === "remote" ? [...new Set(filtered.filter((ref) => ref.kind === kind).map((ref) => ref.label.split("/")[0]))].map((remote) => <details className="git-ref-remote" key={remote} open><summary><Icon name="chevron" /><Icon name="folder" /><span>{remote}</span></summary>{filtered.filter((ref) => ref.kind === kind && ref.label.startsWith(`${remote}/`)).map(row)}</details>) : filtered.filter((ref) => ref.kind === kind).map(row)}
			</details>)}
			{query && !filtered.length && <p className="workbench-empty">{uiI18n.t("workspaceContent:noMatchingBranchesOrTags")}</p>}
		</div>
		{history.data && <div className="git-tree-scope" title={history.data.repositoryRoot}>{history.data.scope ? uiI18n.t("details:projectScope", { scope: history.data.scope }) : uiI18n.t("workspaceContent:entireRepository")}<span>{history.data.repositoryRoot}</span></div>}
	</section>;
}

function CommitGraph({ row, width, filtered }: { row: GraphRow; width: number; filtered: boolean }) {
	useTranslation("workspaceContent");
	const x = (column: number) => column * 14 + 10;
	return <svg className="commit-graph" width={width * 14 + 12} height={32} aria-hidden="true">
		{!filtered && row.lines.map((line, index) => <path key={index} className={`graph-color-${line.color}`} d={`M${x(line.from)} ${line.start} C${x(line.from)} ${(line.start + line.end) / 2} ${x(line.to)} ${(line.start + line.end) / 2} ${x(line.to)} ${line.end}`} />)}
		<circle className={`graph-color-${row.color}`} cx={x(row.column)} cy={16} r={4} />
	</svg>;
}

function HistoryDiff({ root, hash, file, onClose }: { root: string; hash: string; file: CommitFile; onClose: () => void }) {
	useTranslation("workspaceContent");
	const [result, setResult] = useState<DiffPreview>();
	const [error, setError] = useState<string>();
	const [retry, setRetry] = useState(0);
	useEffect(() => {
		let cancelled = false;
		setResult(undefined); setError(undefined);
		void readCommitDiff(root, hash, file.path).then((value) => { if (!cancelled) setResult(value); }).catch((reason) => { if (!cancelled) setError(String(reason)); });
		return () => { cancelled = true; };
	}, [root, hash, file.path, retry]);
	return <section className="history-diff" aria-label={uiI18n.t("workspaceContent:historicalFileDiff")}>
		<header><span title={file.path}>{file.path}</span><IconButton size="compact" aria-label={uiI18n.t("workspaceContent:closeHistoricalDiff")} onClick={onClose}><Icon name="close" /></IconButton></header>
		{!result && !error && <p className="workbench-empty" role="status">{uiI18n.t("workspaceContent:loadingHistoricalDiff")}</p>}
		{error && <div className="workbench-empty error" role="alert"><p>{renderMessage(error)}</p><Button size="compact" onClick={() => setRetry((value) => value + 1)}>{uiI18n.t("workspaceContent:retryDiff")}</Button></div>}
		{result?.kind === "binary" && <p className="workbench-empty">{uiI18n.t("workspaceContent:binaryFileTextDiffUnavailable")}</p>}
		{result?.kind === "text" && <><DiffText content={result.content || uiI18n.t("workspaceContent:noTextChangesInThisFileItsPathOr")} />{result.truncated && <p className="workbench-limit">{uiI18n.t("workspaceContent:diffExceeds2MbShowingTheBeginningOnly")}</p>}</>}
	</section>;
}

type FileNode = { files: CommitFile[]; directories: Map<string, FileNode> };
function buildFileTree(files: CommitFile[]) {
	const root: FileNode = { files: [], directories: new Map() };
	for (const file of files) {
		const parts = file.path.split("/");
		let node = root;
		for (const part of parts.slice(0, -1)) {
			if (!node.directories.has(part)) node.directories.set(part, { files: [], directories: new Map() });
			node = node.directories.get(part)!;
		}
		node.files.push(file);
	}
	return root;
}

function CommitFiles({ node, selected, onSelect }: { node: FileNode; selected?: string; onSelect: (file: CommitFile) => void }) {
	useTranslation("workspaceContent");
	return <>{[...node.directories].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]) => <details className="commit-file-folder" key={name} open><summary><Icon name="chevron" /><Icon name="folder" /><span>{name}</span></summary><div><CommitFiles node={child} selected={selected} onSelect={onSelect} /></div></details>)}{node.files.map((file) => <button className="commit-file" key={file.path} aria-pressed={selected === file.path} title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path} onClick={() => onSelect(file)}><Icon name="file" /><span>{file.path.split("/").pop()}</span><small className={`file-status-${file.status[0]}`}>{file.status[0]}</small></button>)}</>;
}

const filesHeightKey = "skiff.git-tree.files-height.v1";

function CommitDetailsSplit({ files, children }: { files: ReactNode; children: ReactNode }) {
	useTranslation("workspaceContent");
	const container = useRef<HTMLDivElement>(null);
	const [available, setAvailable] = useState(0);
	const [preferredHeight, setPreferredHeight] = useState<number | undefined>(() => {
		try {
			const value = JSON.parse(localStorage.getItem(filesHeightKey) ?? "null");
			return typeof value === "number" && Number.isFinite(value) ? Math.max(80, Math.min(1200, value)) : undefined;
		} catch { return undefined; }
	});
	useEffect(() => {
		const element = container.current;
		if (!element) return;
		const measure = () => { if (element.clientHeight) setAvailable(element.clientHeight); };
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		measure();
		return () => observer.disconnect();
	}, []);
	const bounds = { min: 80, max: Math.max(80, available - 120) };
	const height = Math.max(bounds.min, Math.min(bounds.max, preferredHeight ?? Math.min(200, available * .35)));
	return <div className="commit-details-split" ref={container}>
		<section className="commit-changed-files" aria-label={uiI18n.t("workspaceContent:filesChangedInCommit")} style={{ flexBasis: height }}>{files}</section>
		<ResizeSeparator label={uiI18n.t("workspaceContent:resizeCommitFilesPane")} orientation="horizontal" value={height} bounds={bounds} onResize={setPreferredHeight} onCommit={(value) => {
			setPreferredHeight(value);
			try { localStorage.setItem(filesHeightKey, JSON.stringify(value)); } catch { /* Resizing still works without storage. */ }
		}} />
		<div className="commit-details-scroll">{children}</div>
	</div>;
}

function CommitDetails({ root, commit, refs }: { root: string; commit: HistoryCommit; refs: HistoryRef[] }) {
	useTranslation("workspaceContent");
	const filesTree = useRef<HTMLDivElement>(null);
	const [detail, setDetail] = useState<CommitDetail>();
	const [error, setError] = useState<string>();
	const [retry, setRetry] = useState(0);
	const [file, setFile] = useState<CommitFile>();
	useEffect(() => {
		let cancelled = false;
		setError(undefined); setDetail(undefined);
		void readGitCommit(root, commit.hash).then((value) => { if (!cancelled) setDetail(value); }).catch((reason) => { if (!cancelled) setError(String(reason)); });
		return () => { cancelled = true; };
	}, [root, commit.hash, retry]);
	const tree = useMemo(() => buildFileTree(detail?.files ?? []), [detail]);
	const expandFiles = (open: boolean) => { for (const folder of filesTree.current?.querySelectorAll<HTMLDetailsElement>("details") ?? []) folder.open = open; };
	return <aside className="commit-details" aria-label={uiI18n.t("workspaceContent:commitDetails")}>
		<div className="workbench-toolbar"><strong>{uiI18n.t("workspaceContent:commitDetails")}</strong><span /><CopyButton text={commit.hash} label={uiI18n.t("workspaceContent:copyCommitHash")} /></div>
		<div className="commit-details-content">
			{!detail && !error && <p className="workbench-empty" role="status">{uiI18n.t("workspaceContent:loadingCommit")}</p>}
			{error && <div className="workbench-empty error" role="alert"><p>{renderMessage(error)}</p><Button size="compact" onClick={() => setRetry((value) => value + 1)}>{uiI18n.t("workspaceContent:retryCommitDetails")}</Button></div>}
			{detail && <CommitDetailsSplit files={<><div className="commit-section-label">{uiI18n.t("workspaceContent:changedFiles")}<span>{detail.files.length}</span><div className="commit-file-actions"><TreeExpansionActions disabled={!tree.directories.size} onExpand={() => expandFiles(true)} onCollapse={() => expandFiles(false)} /></div></div><div ref={filesTree}>{detail.files.length ? <CommitFiles node={tree} selected={file?.path} onSelect={setFile} /> : <p className="workbench-empty">{uiI18n.t("workspaceContent:thisCommitHasNoChangesWithinTheProject")}</p>}</div></>}>
				<section className="commit-metadata"><h2>{commit.subject}</h2><div className="commit-hash">{commit.hash.slice(0, 12)}</div><p>{commit.author}<br /><span>{commit.email}</span><br /><time dateTime={commit.date}>{new Date(commit.date).toLocaleString()}</time></p>{refs.length > 0 && <div className="commit-ref-badges">{refs.map((ref) => <span key={ref.name} title={ref.name}><Icon name={ref.kind === "tag" ? "flag" : "git"} />{ref.label}</span>)}</div>}{detail.message.trim() !== commit.subject.trim() && <pre>{detail.message.split("\n").slice(1).join("\n").trim()}</pre>}<p className="commit-parent-note">{detail.parents.length > 1 ? uiI18n.t("details:mergeParent", { commit: detail.parents[0].slice(0, 8) }) : detail.parents.length ? uiI18n.t("details:parent", { commit: detail.parents[0].slice(0, 8) }) : uiI18n.t("workspaceContent:initialCommitComparedWithAnEmptyDirectory")}</p></section>
				{file && <HistoryDiff key={file.path} root={root} hash={commit.hash} file={file} onClose={() => setFile(undefined)} />}
			</CommitDetailsSplit>}
		</div>
	</aside>;
}

export function GitTreeWorkspace({ project, history, branchesOpen, hidden, onBack, onBranches }: { project?: Project; history: GitHistoryState; branchesOpen: boolean; hidden: boolean; onBack: () => void; onBranches: () => void }) {
	useTranslation("workspaceContent");
	const [query, setQuery] = useState("");
	const commits = history.data?.commits ?? [];
	const graph = useMemo(() => layoutCommitGraph(commits), [commits]);
	const width = Math.max(1, ...graph.map((row) => row.width));
	const normalizedQuery = query.trim().toLocaleLowerCase();
	const visible = commits.flatMap((commit, index) => `${commit.subject} ${commit.author} ${commit.hash}`.toLocaleLowerCase().includes(normalizedQuery) ? [{ commit, graph: graph[index] }] : []);
	const selectedRefs = history.data?.refs.filter((ref) => ref.hash === history.selected?.hash) ?? [];
	const referenceLabel = history.reference === "HEAD" ? "HEAD" : history.data?.refs.find((ref) => ref.name === history.reference)?.label ?? uiI18n.t("workspaceContent:allBranches");
	return <section className="git-tree-workspace" aria-label={uiI18n.t("workspaceContent:gitHistoryTree")} hidden={hidden}>
		<header className="git-history-header"><Button size="compact" variant="ghost" onClick={onBack}><Icon name="message" />{uiI18n.t("workspaceContent:backToChat")}</Button><span /><strong>{project?.name ?? "Git Tree"}</strong><small>{uiI18n.t("workspaceContent:commitHistory")}</small><Button className="git-branch-toggle" size="compact" variant="ghost" onClick={onBranches}><Icon name="git" />{uiI18n.t("workspaceContent:branches")}</Button></header>
		{!project ? <div className="workbench-empty">{uiI18n.t("workspaceContent:selectAProjectToBrowseCommitHistory")}</div> : history.local ? <div className="workbench-empty"><Icon name="laptop" size={24} /><p>{uiI18n.t("workspaceContent:localProjectWithoutAGitRepository")}</p></div> : <div className="git-history-columns">
			<section className="commit-log" aria-label={uiI18n.t("workspaceContent:commits")}>
				<div className="git-log-toolbar"><div className="git-tree-search"><Icon name="search" /><Input appearance="plain" aria-label={uiI18n.t("workspaceContent:searchLoadedCommits")} placeholder={uiI18n.t("workspaceContent:searchLoadedCommitsAuthorsOrHashes")} value={query} onChange={(event) => setQuery(event.target.value)} /></div><span title={history.reference || uiI18n.t("workspaceContent:allBranches")}>{referenceLabel}</span>{!branchesOpen && <UpdateProjectButton history={history} />}</div>
				{history.notice && <div className={`workbench-banner ${history.notice.tone}`} role={history.notice.tone === "error" ? "alert" : "status"}>{renderMessage(history.notice.text)}</div>}
				{history.error && <div className="workbench-empty error" role="alert"><p>{renderMessage(history.error)}</p><Button size="compact" onClick={history.refresh}>{uiI18n.t("workspaceContent:retryHistory")}</Button>{history.reference && <Button size="compact" onClick={() => history.selectRef("")}>{uiI18n.t("workspaceContent:viewAllBranches")}</Button>}</div>}
				{history.loading && !history.data && <div className="workbench-empty" role="status">{uiI18n.t("workspaceContent:loadingCommitHistory")}</div>}
				{history.data && <><div className="commit-log-scroll"><GitLogColumns><div className="commit-log-list" role="listbox" aria-label={uiI18n.t("workspaceContent:commitList")}>{visible.map(({ commit, graph: row }) => <button key={commit.hash} role="option" aria-selected={history.selected?.hash === commit.hash} className="commit-log-row" onClick={() => history.select(commit.hash)} onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const next = event.key === "ArrowDown" ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling; (next as HTMLElement | null)?.focus(); (next as HTMLButtonElement | null)?.click(); } }} title={`${commit.subject}\n${commit.hash}\n${commit.author} · ${new Date(commit.date).toLocaleString()}`}>
						<span className="commit-row-main"><CommitGraph row={row} width={width} filtered={!!normalizedQuery} /><span className="commit-subject">{commit.subject}</span></span><span className="commit-author">{commit.author}</span><time dateTime={commit.date}>{commitDateFormat.format(new Date(commit.date))}</time>
					</button>)}</div>{!visible.length && <p className="workbench-empty">{query ? uiI18n.t("workspaceContent:noMatchingCommitsInLoadedHistory") : uiI18n.t("workspaceContent:noCommitsInThisScope")}</p>}{history.data?.hasMore && <div className="git-history-more">{history.limit < 1000 ? <Button size="compact" onClick={history.more}>{uiI18n.t("workspaceContent:loadMoreCommits")}</Button> : <span>{uiI18n.t("workspaceContent:showingTheLatest1000CommitsSelectABranchTo")}</span>}</div>}</GitLogColumns></div><footer className="git-log-footer">{uiI18n.t("details:commitCount", { count: commits.length })}{normalizedQuery && uiI18n.t("details:matchingCommits", { count: visible.length })}</footer></>}
			</section>
			{history.selected ? <CommitDetails key={`${project.path}:${history.selected.hash}`} root={project.path} commit={history.selected} refs={selectedRefs} /> : <aside className="commit-details"><div className="workbench-empty">{uiI18n.t("workspaceContent:selectACommitToSeeDetails")}</div></aside>}
		</div>}
	</section>;
}
