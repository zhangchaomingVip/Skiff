import { message as productMessage } from "../i18n/message";
import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useRef, useState } from "react";
import { useModelContext } from "../chat/modelContext";
import { effectivePermissionLabel, permissionBlockReason, permissionMatches, type CodexPermissionMode } from "../chat/codexPermissions";
import { Button, Popover } from "./ui";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import "./codex-permissions.css";

const modes = [
	{ value: "ask", get name() { return uiI18n.t("permissionsContent:askForApproval"); }, get detail() { return uiI18n.t("permissionsContent:workInsideThisProjectAskBeforeAccessingTheNetwork"); } },
	{ value: "full", get name() { return uiI18n.t("permissionsContent:fullAccess"); }, get detail() { return uiI18n.t("permissionsContent:allowNetworkAccessAndChangesOutsideTheProjectWithout"); } },
] as const;

export function CodexPermissionPicker() {
	useTranslation("permissionsContent");
	const { permissions } = useModelContext();
	const [open, setOpen] = useState(false);
	const [confirmFull, setConfirmFull] = useState(false);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string>();
	const trigger = useRef<HTMLButtonElement>(null);
	if (!permissions) return null;
	const { state, cwd, disabled } = permissions;
	const block = permissionBlockReason(state, cwd);
	const effective = effectivePermissionLabel(state.effective, cwd);
	const matched = state.mode && permissionMatches(state.effective, state.mode, cwd);
	const label = state.changing ? uiI18n.t("permissionsContent:confirmingPermissions") : !state.mode ? uiI18n.t("permissionsContent:useConfiguration") : matched ? state.mode === "full" ? uiI18n.t("permissionsContent:fullAccess") : uiI18n.t("permissionsContent:askForApproval") : uiI18n.t("permissionsContent:permissionsUnconfirmed");
	const close = () => { setOpen(false); trigger.current?.focus(); };
	const select = async (mode: CodexPermissionMode) => {
		setError(undefined);
		if (await permissions.select(mode)) close();
		else setError(productMessage("permissionsContent:permissionsWereNotChangedReviewTheNoticeOrRetry"));
	};
	return <div className="codex-permission-wrap">
		<Button variant="ghost" size="compact" className={`codex-permission-trigger${state.effective?.sandbox === "dangerFullAccess" ? " is-full" : ""}`} ref={trigger} aria-label={uiI18n.t("permissionsContent:codexPermissions")} aria-expanded={open} aria-haspopup="dialog" aria-busy={!!state.changing} title={uiI18n.t("details:permissions", { selection: state.mode ? uiI18n.t("permissionsContent:selectedPermissions") : uiI18n.t("permissionsContent:usingCodexConfiguration"), effective, block: block ? ` · ${block}` : "" })} onClick={() => { if (open) close(); else { setError(undefined); setOpen(true); } }}><Icon name="shield" size={14} /><span>{label}</span></Button>
		{open && <Popover anchor={trigger} onClose={close} className="codex-permission-popover" aria-label={uiI18n.t("permissionsContent:codexPermissionSettings")}>
			<header>{uiI18n.t("permissionsContent:howShouldCodexRunActions")}</header>
			<div role="group" aria-label={uiI18n.t("permissionsContent:permissionMode")}>{modes.map(mode => <Button key={mode.value} variant="ghost" className={`codex-permission-option${mode.value === "full" ? " is-full" : ""}`} aria-pressed={state.mode === mode.value && !!matched} aria-label={uiI18n.t("details:select", { name: mode.name })} disabled={disabled || !!state.changing || !!state.support?.disallowed[mode.value]} title={renderMessage(state.support?.disallowed[mode.value])} onClick={() => { if (mode.value === "full" && !state.fullAccessConfirmed) { close(); setConfirmFull(true); } else void select(mode.value); }}>
				<Icon name="shield" size={18} /><span><strong>{mode.name}{mode.value === "ask" && <small>{uiI18n.t("permissionsContent:recommended")}</small>}</strong><span>{mode.detail}</span>{state.support?.disallowed[mode.value] && <span>{renderMessage(state.support.disallowed[mode.value])}</span>}</span>{state.mode === mode.value && matched && <Icon name="check" size={16} />}
			</Button>)}</div>
			<div className="codex-permission-status" role="status">
				<p>{state.mode ? uiI18n.t("permissionsContent:effectivePermissions") : uiI18n.t("permissionsContent:usingCodexConfiguration")}：{effective}</p>
				{state.effective && <p>{uiI18n.t("permissionsContent:approval")}{state.effective.reviewer === "user" ? state.effective.approval === "never" ? uiI18n.t("permissionsContent:noRoutinePeractionApproval") : uiI18n.t("permissionsContent:userApproval") : state.effective.reviewer === "unknown" ? uiI18n.t("permissionsContent:unconfirmed") : uiI18n.t("permissionsContent:automaticReview")}。{state.mode ? uiI18n.t("permissionsContent:changesApplyToTheNextOperation") : uiI18n.t("permissionsContent:selectingAModeOverridesThisChatOnly")}</p>}
				{disabled && !state.changing && <p>{uiI18n.t("permissionsContent:permissionsCanBeChangedAfterTheCurrentTaskOr")}</p>}
				{block && <p>{renderMessage(block)}</p>}
				{state.support?.warning && <p>{renderMessage(state.support.warning)}</p>}
				{!block && state.support?.windowsSandbox && state.support.windowsSandbox !== "ready" && <p>{uiI18n.t("permissionsContent:theWindowsSandboxIsNotReadySetItUp")}</p>}
			</div>
			{(state.error || error) && <p className="codex-permission-error" role="alert">{renderMessage(state.error ?? error)}</p>}
			<footer><Button variant="ghost" size="compact" disabled={disabled || refreshing} onClick={async () => { setRefreshing(true); try { await permissions.refresh(); } finally { setRefreshing(false); } }}>{refreshing ? uiI18n.t("permissionsContent:checking") : uiI18n.t("permissionsContent:checkAgain")}</Button>{(state.uncertain || block) && <Button variant="ghost" size="compact" disabled={disabled} onClick={() => { close(); permissions.reconnect(); }}>{uiI18n.t("permissionsContent:reconnect")}</Button>}</footer>
		</Popover>}
		{confirmFull && <ConfirmDialog title={uiI18n.t("permissionsContent:enableFullAccess")} description={uiI18n.t("permissionsContent:codexWillBeAbleToAccessTheNetworkAnd")} confirmText={uiI18n.t("permissionsContent:enableFullAccess2")} onConfirm={() => { setOpen(true); void select("full"); }} onClose={() => setConfirmFull(false)} />}
	</div>;
}
