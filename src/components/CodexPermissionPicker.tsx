import { useRef, useState } from "react";
import { useModelContext } from "../chat/modelContext";
import { effectivePermissionLabel, permissionBlockReason, permissionMatches, type CodexPermissionMode } from "../chat/codexPermissions";
import { Button, Popover } from "./ui";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon } from "./Icon";
import "./codex-permissions.css";

const modes = [
	{ value: "ask", name: "请求批准", detail: "在当前项目内工作；访问网络或修改项目外文件时询问。" },
	{ value: "full", name: "完全访问", detail: "允许访问网络和修改项目外文件，无需通常的逐项批准。" },
] as const;

export function CodexPermissionPicker() {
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
	const label = state.changing ? "确认权限…" : !state.mode ? "沿用配置" : matched ? state.mode === "full" ? "完全访问" : "请求批准" : "权限待确认";
	const close = () => { setOpen(false); trigger.current?.focus(); };
	const select = async (mode: CodexPermissionMode) => {
		setError(undefined);
		if (await permissions.select(mode)) close();
		else setError("权限未切换，请查看提示或等待当前操作结束后重试。");
	};
	return <div className="codex-permission-wrap">
		<Button variant="ghost" size="compact" className={`codex-permission-trigger${state.effective?.sandbox === "dangerFullAccess" ? " is-full" : ""}`} ref={trigger} aria-label="Codex 权限" aria-expanded={open} aria-haspopup="dialog" aria-busy={!!state.changing} title={`${state.mode ? "所选权限" : "沿用 Codex 配置"} · 实际：${effective}${block ? ` · ${block}` : ""}`} onClick={() => { if (open) close(); else { setError(undefined); setOpen(true); } }}><Icon name="shield" size={14} /><span>{label}</span></Button>
		{open && <Popover anchor={trigger} onClose={close} className="codex-permission-popover" aria-label="Codex 权限设置">
			<header>Codex 如何执行操作？</header>
			<div role="group" aria-label="权限模式">{modes.map(mode => <Button key={mode.value} variant="ghost" className={`codex-permission-option${mode.value === "full" ? " is-full" : ""}`} aria-pressed={state.mode === mode.value && !!matched} aria-label={`选择${mode.name}`} disabled={disabled || !!state.changing || !!state.support?.disallowed[mode.value]} title={state.support?.disallowed[mode.value]} onClick={() => { if (mode.value === "full" && !state.fullAccessConfirmed) { close(); setConfirmFull(true); } else void select(mode.value); }}>
				<Icon name="shield" size={18} /><span><strong>{mode.name}{mode.value === "ask" && <small>推荐</small>}</strong><span>{mode.detail}</span>{state.support?.disallowed[mode.value] && <span>{state.support.disallowed[mode.value]}</span>}</span>{state.mode === mode.value && matched && <Icon name="check" size={16} />}
			</Button>)}</div>
			<div className="codex-permission-status" role="status">
				<p>{state.mode ? "实际生效" : "沿用 Codex 配置"}：{effective}</p>
				{state.effective && <p>审批：{state.effective.reviewer === "user" ? state.effective.approval === "never" ? "无需通常的逐项批准" : "由用户决定" : state.effective.reviewer === "unknown" ? "未确认" : "自动审查"}。{state.mode ? "调整应用于下一轮操作。" : "选择模式后仅覆盖此对话。"}</p>}
				{disabled && !state.changing && <p>当前任务或操作结束后可调整权限。</p>}
				{block && <p>{block}</p>}
				{state.support?.warning && <p>{state.support.warning}</p>}
				{!block && state.support?.windowsSandbox && state.support.windowsSandbox !== "ready" && <p>Windows 沙箱未就绪；请求批准模式需在 Codex CLI 完成沙箱配置后使用。</p>}
			</div>
			{(state.error || error) && <p className="codex-permission-error" role="alert">{state.error ?? error}</p>}
			<footer><Button variant="ghost" size="compact" disabled={disabled || refreshing} onClick={async () => { setRefreshing(true); try { await permissions.refresh(); } finally { setRefreshing(false); } }}>{refreshing ? "检测中…" : "重新检测"}</Button>{(state.uncertain || block) && <Button variant="ghost" size="compact" disabled={disabled} onClick={() => { close(); permissions.reconnect(); }}>重新连接</Button>}</footer>
		</Popover>}
		{confirmFull && <ConfirmDialog title="启用完全访问？" description="Codex 将能够访问网络并修改项目外文件，无需通常的逐项批准。此选择仅用于当前对话，仍受系统权限和组织策略限制。" confirmText="启用完全访问" onConfirm={() => { setOpen(true); void select("full"); }} onClose={() => setConfirmFull(false)} />}
	</div>;
}
