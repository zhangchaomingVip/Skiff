import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Icon } from "./Icon";
import { useContext, useId, useState } from "react";
import { Button } from "./ui";
import { ProjectChangesNavigationContext } from "../workbench/projectChangesNavigation";
import type { FileOp } from "../chat/turnResults";
import { projectRelativePath } from "../workbench/projectWorkbench";

const OP_LABEL: Record<FileOp["op"], string> = { get create() { return uiI18n.t("workspaceContent:created"); }, get edit() { return uiI18n.t("workspaceContent:edited"); }, get delete() { return uiI18n.t("workspaceContent:deleted"); } };

function DiffCount({ op }: { op: Pick<FileOp, "additions" | "removals"> }) {
	useTranslation("workspaceContent");
	if (op.additions === undefined && op.removals === undefined) return null;
	return <span className="result-card-diff">
		{op.additions !== undefined && <span className="added" aria-label={uiI18n.t("details:addedLines", { count: op.additions })}>+{op.additions.toLocaleString("en-US")}</span>}
		{op.removals !== undefined && <span className="removed" aria-label={uiI18n.t("details:removedLines", { count: op.removals })}>-{op.removals.toLocaleString("en-US")}</span>}
	</span>;
}

/** Show each full path, with the directory quieter than the file name. */
function FileRow({ op }: { op: FileOp }) {
	useTranslation("workspaceContent");
	const navigation = useContext(ProjectChangesNavigationContext);
	const path = navigation && op.op !== "delete" ? projectRelativePath(navigation.root, op.path) : undefined;
	const separator = Math.max(op.path.lastIndexOf("/"), op.path.lastIndexOf("\\")) + 1;
	const name = <><span className="result-card-directory">{op.path.slice(0, separator)}</span>{op.path.slice(separator)}</>;
	return <li className="result-card-item">
		{navigation && path !== undefined ? <button className="result-card-path result-card-file" title={op.path} aria-label={uiI18n.t("details:openFile", { path: op.path })} onClick={() => navigation.onOpenFile(path)}>{name}</button> : <span className="result-card-path" title={op.path}><span className="sr-only">{OP_LABEL[op.op]} </span>{name}</span>}
		<DiffCount op={op} />
	</li>;
}

function GroupCard({ label, ops }: { label: string; ops: FileOp[] }) {
	useTranslation("workspaceContent");
	const navigation = useContext(ProjectChangesNavigationContext);
	const [expanded, setExpanded] = useState(false);
	const listId = useId();
	const single = ops.length === 1 ? ops[0] : undefined;
	const path = single && navigation && single.op !== "delete" ? projectRelativePath(navigation.root, single.path) : undefined;
	const title = single ? `${OP_LABEL[single.op]} ${single.path.slice(Math.max(single.path.lastIndexOf("/"), single.path.lastIndexOf("\\")) + 1)}` : label;
	const visibleOps = expanded ? ops : ops.slice(0, 3);
	const deleted = ops[0].op === "delete";
	const totals = ops.reduce((sum, op) => ({
		additions: op.additions === undefined ? sum.additions : (sum.additions ?? 0) + op.additions,
		removals: op.removals === undefined ? sum.removals : (sum.removals ?? 0) + op.removals,
	}), {} as Pick<FileOp, "additions" | "removals">);
	return <section className="result-card" aria-label={title}>
		<div className="result-card-head">
			<span className={`result-card-icon${deleted ? " is-delete" : ""}`}><Icon name={deleted ? "trash" : "fileChanges"} size={24} /></span>
			<span className="result-card-main">
				{single && navigation && path !== undefined ? <button className="result-card-title result-card-file" title={single.path} aria-label={uiI18n.t("details:openFile", { path: single.path })} onClick={() => navigation.onOpenFile(path)}>{title}</button> : <span className="result-card-title" title={single?.path}>{title}</span>}
				<DiffCount op={totals} />
			</span>
			{navigation && <Button size="compact" className="result-card-view" onClick={() => navigation.onOpen()}>{navigation.label}</Button>}
		</div>
		{!single && <ul id={listId} className="result-card-list">{visibleOps.map((op) => <FileRow key={op.path} op={op} />)}</ul>}
		{ops.length > 3 && <button type="button" className="result-card-more" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded((value) => !value)}>{expanded ? uiI18n.t("workspaceContent:collapse") : uiI18n.t("details:moreFiles", { count: ops.length - 3 })}<Icon name="chevron" size={14} /></button>}
	</section>;
}

/** Structured task outcome after the final body; plain answers render nothing. */
export function ResultCards({ ops }: { ops: FileOp[] }) {
	useTranslation("workspaceContent");
	if (!ops.length) return null;
	const deletions = ops.filter((op) => op.op === "delete");
	const changes = ops.filter((op) => op.op !== "delete");
	const changeLabel = changes.every((op) => op.op === "create") ? uiI18n.t("workspaceContent:created") : changes.every((op) => op.op === "edit") ? uiI18n.t("workspaceContent:edited") : uiI18n.t("workspaceContent:modified");
	return <div className="result-cards">
		{changes.length > 0 && <GroupCard label={uiI18n.t("details:changedFiles", { label: changeLabel, count: changes.length })} ops={changes} />}
		{deletions.length > 0 && <GroupCard label={uiI18n.t("details:deletedFiles", { count: deletions.length })} ops={deletions} />}
	</div>;
}
