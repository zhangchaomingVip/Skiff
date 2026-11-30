import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HARNESS_CONFIG_EVENT, readHarnessConfig, writeHarnessConfig, type HarnessKind } from "../chat/harnessConfig";
import { CodexRpc } from "../rpc/CodexRpc";
import { record } from "../chat/codexState";
import { Button, Dialog, IconButton, Input, Popover, Select } from "./ui";
import { Icon } from "./Icon";
import { HarnessMark } from "./HarnessIcon";
import type { SettingsEditorHandle } from "./settingsEditor";
import "./harness-settings.css";

interface HarnessStatus { path: string; version: string }
interface Detection { path: string; status?: HarnessStatus; error?: string }
const pathKey = (engine: HarnessKind) => engine === "claude" ? "claudePath" : engine === "pi" ? "piPath" : "codexPath";
const names = { pi: "pi", codex: "Codex CLI", claude: "Claude Code" };
const displayNames = { pi: "Pi", codex: "Codex", claude: "Claude" };

export const HarnessSettings = forwardRef<SettingsEditorHandle, { onLockChange: (locked: boolean, pending: boolean) => void; onManageProviders: () => void }>(function HarnessSettings({ onLockChange, onManageProviders }, ref) {
	const [saved, setSaved] = useState(readHarnessConfig);
	const [draft, setDraft] = useState(readHarnessConfig);
	const [detections, setDetections] = useState<Partial<Record<HarnessKind, Detection>>>({});
	const [savedDetections, setSavedDetections] = useState<Partial<Record<HarnessKind, Detection>>>({});
	const [pending, setPending] = useState<string>();
	const [notice, setNotice] = useState<string>();
	const [error, setError] = useState<string>();
	const [auth, setAuth] = useState<{ path: string; message: string; error?: boolean }>();
	const [menu, setMenu] = useState<HarnessKind>();
	const [editing, setEditing] = useState<HarnessKind>();
	const menuAnchor = useRef<HTMLButtonElement | null>(null);
	const detectionRevision = useRef({ pi: 0, codex: 0, claude: 0 });
	const live = useRef(true);
	const busy = useRef(false);
	const dirty = saved.claudePath !== draft.claudePath.trim() || saved.piPath !== draft.piPath.trim() || saved.codexPath !== draft.codexPath.trim();
	useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
	useEffect(() => {
		let cancelled = false;
		for (const engine of ["pi", "codex", "claude"] as const) {
			const path = saved[pathKey(engine)];
			const revision = ++detectionRevision.current[engine];
			const update = (result: Detection) => {
				if (cancelled || revision !== detectionRevision.current[engine]) return;
				setDetections(previous => ({ ...previous, [engine]: result }));
				setSavedDetections(previous => ({ ...previous, [engine]: result }));
			};
			void invoke<HarnessStatus>("harness_status", { engine, path: path || null }).then(status => update({ path, status }), reason => update({ path, error: String(reason) }));
		}
		return () => { cancelled = true; };
	}, [saved.piPath, saved.codexPath, saved.claudePath]);
	useEffect(() => {
		const changed = () => setSaved(readHarnessConfig());
		window.addEventListener(HARNESS_CONFIG_EVENT, changed);
		return () => window.removeEventListener(HARNESS_CONFIG_EVENT, changed);
	}, []);
	useImperativeHandle(ref, () => ({ pending: !!pending, editing: dirty, dirty, back: () => { setDraft(saved); setError(undefined); setNotice(undefined); } }));
	useEffect(() => { onLockChange(dirty || !!pending, !!pending); }, [dirty, pending, onLockChange]);
	const start = (operation: string) => {
		if (busy.current) return false;
		busy.current = true; setPending(operation); setError(undefined); setNotice(undefined); return true;
	};
	const finish = () => { busy.current = false; if (live.current) setPending(undefined); };
	const detect = async (engine: HarnessKind, save: boolean) => {
		if (!start(`${engine}:${save ? "save" : "detect"}`)) return;
		detectionRevision.current[engine]++;
		const path = draft[pathKey(engine)].trim();
		try {
			const status = await invoke<HarnessStatus>("harness_status", { engine, path: path || null });
			if (!live.current) return;
			setDetections(previous => ({ ...previous, [engine]: { path, status } }));
			if (save) {
				const next = { ...readHarnessConfig(), [pathKey(engine)]: path };
				writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, [pathKey(engine)]: path }));
				setNotice(`${names[engine]} 路径已保存，下次连接生效。`);
			}
			if (save || path === saved[pathKey(engine)]) setSavedDetections(previous => ({ ...previous, [engine]: { path, status } }));
		} catch (reason) {
			if (live.current) { setDetections(previous => ({ ...previous, [engine]: { path, error: String(reason) } })); setError(save ? `路径未保存：${String(reason)}` : undefined); }
			if (live.current && !save && path === saved[pathKey(engine)]) setSavedDetections(previous => ({ ...previous, [engine]: { path, error: String(reason) } }));
		} finally { finish(); }
	};
	const detectAuth = async () => {
		if (!start("codex:auth")) return;
		const path = draft.codexPath.trim();
		const rpc = new CodexRpc();
		try {
			const { path: cwd } = await invoke<{ path: string }>("get_workspace_directory");
			await rpc.start(cwd, undefined, path);
			const result = await rpc.request<Record<string, unknown>>("account/read", { refreshToken: false });
			const account = record(result.account);
			const message = account.type ? `已配置认证（${String(account.type)}）` : result.requiresOpenaiAuth === false ? "认证由 Codex 配置的提供商管理" : result.requiresOpenaiAuth === true ? "尚未登录，请在终端运行 codex login" : "认证状态未知，请检查 Codex CLI 配置";
			if (live.current) setAuth({ path, message });
		} catch (reason) { if (live.current) setAuth({ path, message: `认证检测失败：${String(reason)}`, error: true }); }
		finally { await rpc.stop().catch(() => undefined); finish(); }
	};
	const setDefault = (defaultEngine: HarnessKind) => {
		try { const next = { ...readHarnessConfig(), defaultEngine }; writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, defaultEngine })); setError(undefined); setNotice("默认引擎已保存，仅影响之后新建的对话。"); }
		catch (reason) { setError(`默认引擎未保存：${String(reason)}`); }
	};
	const closeEditor = () => { setEditing(undefined); setDraft(saved); setError(undefined); setNotice(undefined); };
	const editPath = (engine: HarnessKind) => { setMenu(undefined); setEditing(engine); setDetections(previous => ({ ...previous, [engine]: savedDetections[engine] })); setError(undefined); setNotice(undefined); };
	const editKey = editing ? pathKey(editing) : "piPath";
	const editPathValue = draft[editKey].trim();
	const editResult = editing && detections[editing]?.path === editPathValue ? detections[editing] : undefined;
	return <section className="settings-page harness-settings" aria-labelledby="harness-title">
		<h2 id="harness-title">对话引擎（Harness）</h2>
		<div className="settings-group"><div className="settings-row">
			<div className="settings-row-text"><label className="settings-row-title" htmlFor="harness-default">默认引擎</label><span className="settings-row-hint">用于新建对话</span></div>
			<Select id="harness-default" value={saved.defaultEngine} disabled={!!pending} onChange={event => setDefault(event.target.value as HarnessKind)}><option value="pi">Pi</option><option value="codex">Codex</option><option value="claude">Claude</option></Select>
		</div></div>
		<table className="harness-table" aria-label="对话引擎列表">
			<colgroup><col /><col className="harness-version-column" /><col className="harness-actions-column" /></colgroup>
			<thead><tr><th scope="col">引擎 · 3</th><th scope="col">版本</th><th scope="col">操作</th></tr></thead>
			<tbody>{(["pi", "codex", "claude"] as const).map(engine => {
			const path = saved[pathKey(engine)], detection = savedDetections[engine];
			const result = detection?.path === path ? detection : undefined;
			const programPath = result?.status?.path || path || "自动检测路径";
			return <tr key={engine} aria-label={`${displayNames[engine]} 引擎`}>
				<td><div className="harness-identity"><HarnessMark engine={engine} size={28} /><div className="harness-identity-text"><span className="harness-name">{displayNames[engine]}{saved.defaultEngine === engine && <span className="harness-default-badge">默认</span>}</span><code className="harness-path" title={programPath}>{programPath}</code></div></div></td>
				<td className="harness-version" title={result?.status?.version}>{pending === `${engine}:detect` ? <span className="settings-row-hint" role="status">检测中…</span> : result?.status ? result.status.version.replace(/^(?:codex(?:-cli)?|pi)\s+v?/i, "") : <span className="settings-row-hint">{result?.error ? "不可用" : detection ? "待检测" : "检测中…"}</span>}</td>
				<td className="harness-actions"><IconButton variant="ghost" disabled={!!pending} aria-label={`${displayNames[engine]} 更多操作`} aria-expanded={menu === engine} aria-haspopup="dialog" onClick={event => { menuAnchor.current = event.currentTarget; setMenu(menu === engine ? undefined : engine); }}><Icon name="more" size={20} /></IconButton></td>
			</tr>;
		})}</tbody></table>
		{menu && <Popover anchor={menuAnchor} className="harness-menu" aria-label={`${displayNames[menu]} 操作`} onClose={() => setMenu(undefined)}>
			<Button variant="ghost" autoFocus onClick={() => editPath(menu)}><Icon name="edit" size={16} />程序设置</Button>
			<Button variant="ghost" onClick={() => { void detect(menu, false); setMenu(undefined); }}><Icon name="refresh" size={16} />重新检测</Button>
			{menu === "pi" && <Button variant="ghost" onClick={() => { setMenu(undefined); onManageProviders(); }}><Icon name="sliders" size={16} />管理供应商</Button>}
		</Popover>}
		{editing && <Dialog className="harness-editor" aria-label={`${names[editing]} 设置`} pending={!!pending} onClose={closeEditor} returnFocusSelector={`[aria-label="${displayNames[editing]} 更多操作"]`}>
			<header className="harness-editor-header"><div className="harness-identity"><HarnessMark engine={editing} size={24} /><h3>{displayNames[editing]} 设置</h3></div><IconButton variant="ghost" aria-label="关闭程序设置" disabled={!!pending} onClick={closeEditor}><Icon name="close" size={18} /></IconButton></header>
			<p className="settings-row-hint">{editing === "claude" ? "沿用 Claude Code 的登录与配置，支持 CC Switch；会话默认请求批准。配置目录遵循 CLAUDE_CONFIG_DIR。" : editing === "pi" ? "模型与认证在供应商设置中管理。" : "使用 Codex CLI 的登录与提供商配置。"}</p>
			<label className="settings-row-title" htmlFor={`harness-${editing}-path`}>程序路径（留空自动检测）</label>
			<Input id={`harness-${editing}-path`} value={draft[editKey]} placeholder={editing === "claude" ? "claude.exe 或 claude.cmd" : editing === "pi" ? "pi 或 pi.cmd" : "codex.exe 或 codex.cmd"} disabled={!!pending} onChange={event => { setDraft(previous => ({ ...previous, [editKey]: event.target.value })); setError(undefined); setNotice(undefined); }} />
			{editResult?.status && <div className="harness-detection" role="status"><span>{editResult.status.version}</span><code>{editResult.status.path}</code></div>}
			{editResult?.error && !error && <p className="form-error" role="alert">{editResult.error}</p>}
			{editing === "codex" && <div className="harness-auth"><Button size="compact" disabled={!!pending} loading={pending === "codex:auth"} onClick={() => void detectAuth()}>检测认证状态</Button>{auth?.path === editPathValue && <p role={auth.error ? "alert" : "status"} className={auth.error ? "form-error" : "settings-row-hint"}>{auth.message}</p>}</div>}
			{notice && <p role="status" className="settings-deferred">{notice}</p>}{error && <p role="alert" className="form-error">{error}</p>}
			<footer className="harness-editor-footer"><span className="settings-row-hint">路径保存后，下次连接生效</span><div><Button disabled={!!pending} onClick={() => void detect(editing, false)} loading={pending === `${editing}:detect`}>检测程序</Button><Button variant="primary" disabled={!!pending || saved[editKey] === editPathValue} onClick={() => void detect(editing, true)} loading={pending === `${editing}:save`}>保存路径</Button></div></footer>
		</Dialog>}
		{!editing && notice && <p role="status" className="settings-deferred">{notice}</p>}{!editing && error && <p role="alert" className="form-error">{error}</p>}
	</section>;
});
