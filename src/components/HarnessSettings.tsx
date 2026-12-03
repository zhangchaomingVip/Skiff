import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HARNESS_CONFIG_EVENT, readHarnessConfig, writeHarnessConfig, type HarnessKind } from "../chat/harnessConfig";
import { displayHarnessVersion, newerHarnessVersion } from "../chat/harnessVersion";
import { CodexRpc } from "../rpc/CodexRpc";
import { record } from "../chat/codexState";
import { Button, Dialog, IconButton, Input } from "./ui";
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
	const [latestVersions, setLatestVersions] = useState<Partial<Record<HarnessKind, string>>>({});
	const [pending, setPending] = useState<string>();
	const [notice, setNotice] = useState<string>();
	const [error, setError] = useState<string>();
	const [auth, setAuth] = useState<{ path: string; message: string; error?: boolean }>();
	const [dragging, setDragging] = useState<HarnessKind>();
	const [dropTarget, setDropTarget] = useState<{ engine: HarnessKind; before: boolean }>();
	const [editing, setEditing] = useState<HarnessKind>();
	const detectionRevision = useRef({ pi: 0, codex: 0, claude: 0 });
	const draggingRef = useRef<HarnessKind>();
	const live = useRef(true);
	const busy = useRef(false);
	const dirty = saved.claudePath !== draft.claudePath.trim() || saved.piPath !== draft.piPath.trim() || saved.codexPath !== draft.codexPath.trim();
	useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
	useEffect(() => {
		let cancelled = false;
		for (const engine of ["pi", "codex", "claude"] as const) {
			void invoke<string>("harness_latest_version", { engine }).then(version => {
				if (!cancelled) setLatestVersions(previous => ({ ...previous, [engine]: version }));
			}).catch(() => { /* Offline checks must not hide installed versions. */ });
		}
		return () => { cancelled = true; };
	}, []);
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
		if (!readHarnessConfig().enabled[defaultEngine]) { setError("请先启用该应用，再将其设为默认引擎。"); return; }
		try { const next = { ...readHarnessConfig(), defaultEngine }; writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, defaultEngine })); setError(undefined); setNotice("默认引擎已保存，仅影响之后新建的对话。"); }
		catch (reason) { setError(`默认引擎未保存：${String(reason)}`); }
	};
	const setEnabled = (engine: HarnessKind, enabled: boolean) => {
		try {
			const current = readHarnessConfig();
			const nextEnabled = { ...current.enabled, [engine]: enabled };
			if (!current.order.some(item => nextEnabled[item])) { setError("至少保留一个启用的应用。"); return; }
			const defaultEngine = nextEnabled[current.defaultEngine] ? current.defaultEngine : current.order.find(item => nextEnabled[item]) ?? current.defaultEngine;
			const next = { ...current, enabled: nextEnabled, defaultEngine };
			writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, ...next }));
			setError(undefined);
			setNotice(defaultEngine !== current.defaultEngine ? `${displayNames[current.defaultEngine]} 已停用，默认引擎已切换为 ${displayNames[defaultEngine]}。` : undefined);
		} catch (reason) { setError(`设置未保存：${String(reason)}`); }
	};
	const upgrade = async (engine: HarnessKind) => {
		if (!start(`${engine}:upgrade`)) return;
		try { await invoke("harness_upgrade", { engine }); }
		catch (reason) { if (live.current) setError(`${displayNames[engine]}升级失败：${String(reason)}`); return; }
		finally { finish(); }
		if (live.current) void detect(engine, false);
	};
	const closeEditor = () => { setEditing(undefined); setDraft(saved); setError(undefined); setNotice(undefined); };
	const editPath = (engine: HarnessKind) => { setEditing(engine); setDetections(previous => ({ ...previous, [engine]: savedDetections[engine] })); setError(undefined); setNotice(undefined); };
	const reorder = (source: HarnessKind, target: HarnessKind, before: boolean) => {
		draggingRef.current = undefined;
		setDragging(undefined); setDropTarget(undefined);
		if (source === target || pending) return;
		const current = readHarnessConfig();
		const order = current.order.filter(engine => engine !== source);
		order.splice(order.indexOf(target) + (before ? 0 : 1), 0, source);
		if (order.every((engine, index) => engine === current.order[index])) return;
		try {
			const next = { ...current, order };
			writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, order }));
			setError(undefined); setNotice("应用顺序已保存。");
		} catch (reason) { setError(`应用顺序未保存：${String(reason)}`); }
	};
	const editKey = editing ? pathKey(editing) : "piPath";
	const editPathValue = draft[editKey].trim();
	const editResult = editing && detections[editing]?.path === editPathValue ? detections[editing] : undefined;
	return <section className="settings-page harness-settings" aria-labelledby="harness-title">
		<h2 id="harness-title">应用</h2>
		<div className="harness-list" role="list" aria-label="应用列表" onDragLeave={event => {
			if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget as Node)) return;
			const rect = event.currentTarget.getBoundingClientRect();
			if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setDropTarget(undefined);
		}}>{saved.order.map(engine => {
			const path = saved[pathKey(engine)], detection = savedDetections[engine];
			const result = detection?.path === path ? detection : undefined;
			const programPath = result?.status?.path || path || "自动检测路径";
			const newVersion = result?.status && newerHarnessVersion(result.status.version, latestVersions[engine]);
			return <div key={engine} role="listitem" aria-label={`${displayNames[engine]} 引擎`} className={`settings-row harness-row${dragging === engine ? " is-dragging" : dropTarget?.engine === engine ? (dropTarget.before ? " drop-above" : " drop-below") : ""}`} draggable={!pending} onDragStart={event => {
				if (pending) { event.preventDefault(); return; }
				draggingRef.current = engine;
				setDragging(engine);
				event.dataTransfer.effectAllowed = "move";
				event.dataTransfer.setData("text/plain", engine);
			}} onDragEnd={() => { draggingRef.current = undefined; setDragging(undefined); setDropTarget(undefined); }} onDragOver={event => {
				const source = draggingRef.current;
				if (!source || source === engine || pending) return;
				event.preventDefault(); event.dataTransfer.dropEffect = "move";
				const rect = event.currentTarget.getBoundingClientRect();
				setDropTarget({ engine, before: event.clientY < rect.top + rect.height / 2 });
			}} onDrop={event => {
				const source = draggingRef.current;
				if (!source || source === engine) return;
				event.preventDefault();
				const rect = event.currentTarget.getBoundingClientRect();
				reorder(source, engine, event.clientY < rect.top + rect.height / 2);
			}}>
				<div className="harness-identity"><IconButton variant="ghost" size="compact" className="harness-drag-handle" aria-label={`调整${displayNames[engine]}顺序`} title="拖拽任意位置调整顺序，也可使用上下方向键" disabled={!!pending} onKeyDown={event => {
					if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
					event.preventDefault();
					const before = event.key === "ArrowUp", target = saved.order[saved.order.indexOf(engine) + (before ? -1 : 1)];
					if (target) reorder(engine, target, before);
				}}><Icon name="grip" size={16} /></IconButton><button type="button" className="harness-app-button" aria-label={`${displayNames[engine]} 程序设置`} aria-haspopup="dialog" disabled={!!pending} onClick={() => editPath(engine)}><HarnessMark engine={engine} size={22} /><span className="harness-identity-text"><span className="harness-name">{displayNames[engine]}{saved.defaultEngine === engine && <span className="settings-badge is-accent">默认</span>}</span><span className="harness-meta"><code className="harness-path" title={programPath}>{programPath}</code>{pending === `${engine}:detect` ? <span className="settings-badge is-plain" role="status">检测中…</span> : result?.status ? <span className="settings-badge is-mono" title={`已安装 ${displayHarnessVersion(result.status.version)}`}>{displayHarnessVersion(result.status.version)}</span> : <span className="settings-badge" data-tone={result?.error ? "error" : "warn"}>{result?.error ? "不可用" : detection ? "待检测" : "检测中…"}</span>}{newVersion && <span className="settings-badge harness-new-version" data-tone="warn" title={`有新版本 ${newVersion}`}>↑ {newVersion}</span>}</span></span></button></div>
				<div className="harness-row-end">
					<div className="harness-upgrade-content" data-update={newVersion ? "true" : undefined}><Button size="compact" title={newVersion ? `有新版本 ${newVersion}` : undefined} disabled={!!pending || !result?.status} loading={pending === `${engine}:upgrade`} onClick={() => void upgrade(engine)}><Icon name="upgrade" size={15} />升级</Button></div>
					<button type="button" role="switch" className="harness-toggle" aria-label={`启用${displayNames[engine]}`} aria-checked={saved.enabled[engine]} disabled={!!pending} onClick={() => setEnabled(engine, !saved.enabled[engine])}><span /></button>
				</div>
			</div>;
		})}</div>
		{editing && <Dialog className="harness-editor" aria-label={`${names[editing]} 设置`} pending={!!pending} onClose={closeEditor} returnFocusSelector={`[aria-label="${displayNames[editing]} 程序设置"]`}>
			<header className="harness-editor-header"><div className="harness-identity"><HarnessMark engine={editing} size={24} /><h3>{displayNames[editing]} 设置</h3></div><IconButton variant="ghost" aria-label="关闭程序设置" disabled={!!pending} onClick={closeEditor}><Icon name="close" size={18} /></IconButton></header>
			<div className="harness-editor-actions">{saved.defaultEngine !== editing && <Button size="compact" disabled={!!pending || !saved.enabled[editing]} onClick={() => setDefault(editing)}>设为默认</Button>}{editing === "pi" && <Button size="compact" disabled={!!pending || dirty} onClick={() => { closeEditor(); onManageProviders(); }}>管理供应商</Button>}</div>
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
