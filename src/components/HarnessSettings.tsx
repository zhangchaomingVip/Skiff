import { renderMessage } from "../i18n/message";
import { useConnectionText, connectionMessage as message, type ConnectionText } from "../i18n/connectionMessages";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { invoke } from "../rpc/invoke";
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
	const { t, renderText } = useConnectionText();
	const [saved, setSaved] = useState(readHarnessConfig);
	const [draft, setDraft] = useState(readHarnessConfig);
	const [detections, setDetections] = useState<Partial<Record<HarnessKind, Detection>>>({});
	const [savedDetections, setSavedDetections] = useState<Partial<Record<HarnessKind, Detection>>>({});
	const [latestVersions, setLatestVersions] = useState<Partial<Record<HarnessKind, string>>>({});
	const [pending, setPending] = useState<string>();
	const [notice, setNotice] = useState<ConnectionText>();
	const [error, setError] = useState<ConnectionText>();
	const [auth, setAuth] = useState<{ path: string; message: ConnectionText; error?: boolean }>();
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
				setNotice(message("harness.pathSaved", { name: names[engine] }));
			}
			if (save || path === saved[pathKey(engine)]) setSavedDetections(previous => ({ ...previous, [engine]: { path, status } }));
		} catch (reason) {
			if (live.current) { setDetections(previous => ({ ...previous, [engine]: { path, error: String(reason) } })); setError(save ? message("harness.pathFailed", { detail: String(reason) }) : undefined); }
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
			const authMessage = account.type ? message("harness.authConfigured", { type: String(account.type) }) : result.requiresOpenaiAuth === false ? message("harness.authProvider") : result.requiresOpenaiAuth === true ? message("harness.authLogin") : message("harness.authUnknown");
			if (live.current) setAuth({ path, message: authMessage });
		} catch (reason) { if (live.current) setAuth({ path, message: message("harness.authFailed", { detail: String(reason) }), error: true }); }
		finally { await rpc.stop().catch(() => undefined); finish(); }
	};
	const setDefault = (defaultEngine: HarnessKind) => {
		if (!readHarnessConfig().enabled[defaultEngine]) { setError(message("harness.enableFirst")); return; }
		try { const next = { ...readHarnessConfig(), defaultEngine }; writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, defaultEngine })); setError(undefined); setNotice(message("harness.defaultSaved")); }
		catch (reason) { setError(message("harness.defaultFailed", { detail: String(reason) })); }
	};
	const setEnabled = (engine: HarnessKind, enabled: boolean) => {
		try {
			const current = readHarnessConfig();
			const nextEnabled = { ...current.enabled, [engine]: enabled };
			if (!current.order.some(item => nextEnabled[item])) { setError(message("harness.keepOne")); return; }
			const defaultEngine = nextEnabled[current.defaultEngine] ? current.defaultEngine : current.order.find(item => nextEnabled[item]) ?? current.defaultEngine;
			const next = { ...current, enabled: nextEnabled, defaultEngine };
			writeHarnessConfig(next); setSaved(next); setDraft(previous => ({ ...previous, ...next }));
			setError(undefined);
			setNotice(defaultEngine !== current.defaultEngine ? message("harness.defaultChanged", { previous: displayNames[current.defaultEngine], next: displayNames[defaultEngine] }) : undefined);
		} catch (reason) { setError(message("harness.settingsFailed", { detail: String(reason) })); }
	};
	const upgrade = async (engine: HarnessKind) => {
		if (!start(`${engine}:upgrade`)) return;
		try { await invoke("harness_upgrade", { engine }); }
		catch (reason) { if (live.current) setError(message("harness.upgradeFailed", { name: displayNames[engine], detail: String(reason) })); return; }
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
			setError(undefined); setNotice(message("harness.orderSaved"));
		} catch (reason) { setError(message("harness.orderFailed", { detail: String(reason) })); }
	};
	const editKey = editing ? pathKey(editing) : "piPath";
	const editPathValue = draft[editKey].trim();
	const editResult = editing && detections[editing]?.path === editPathValue ? detections[editing] : undefined;
	return <section className="settings-page harness-settings" aria-labelledby="harness-title">
		<h2 id="harness-title">{t("harness.title")}</h2>
		<div className="harness-list" role="list" aria-label={t("harness.list")} onDragLeave={event => {
			if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget as Node)) return;
			const rect = event.currentTarget.getBoundingClientRect();
			if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setDropTarget(undefined);
		}}>{saved.order.map(engine => {
			const path = saved[pathKey(engine)], detection = savedDetections[engine];
			const result = detection?.path === path ? detection : undefined;
			const programPath = result?.status?.path || path || t("harness.autoPath");
			const newVersion = result?.status && newerHarnessVersion(result.status.version, latestVersions[engine]);
			return <div key={engine} role="listitem" aria-label={t("harness.engine", { name: displayNames[engine] })} className={`settings-row harness-row${dragging === engine ? " is-dragging" : dropTarget?.engine === engine ? (dropTarget.before ? " drop-above" : " drop-below") : ""}`} draggable={!pending} onDragStart={event => {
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
				<div className="harness-identity"><IconButton variant="ghost" size="compact" className="harness-drag-handle" aria-label={t("harness.reorder", { name: displayNames[engine] })} title={t("harness.dragHint")} disabled={!!pending} onKeyDown={event => {
					if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
					event.preventDefault();
					const before = event.key === "ArrowUp", target = saved.order[saved.order.indexOf(engine) + (before ? -1 : 1)];
					if (target) reorder(engine, target, before);
				}}><Icon name="grip" size={16} /></IconButton><button type="button" className="harness-app-button" data-harness-settings={engine} aria-label={t("harness.programSettings", { name: displayNames[engine] })} aria-haspopup="dialog" disabled={!!pending} onClick={() => editPath(engine)}><HarnessMark engine={engine} size={22} /><span className="harness-identity-text"><span className="harness-name">{displayNames[engine]}{saved.defaultEngine === engine && <span className="settings-badge is-accent">{t("harness.default")}</span>}</span><span className="harness-meta"><code className="harness-path" title={programPath}>{programPath}</code>{pending === `${engine}:detect` ? <span className="settings-badge is-plain" role="status">{t("harness.detecting")}</span> : result?.status ? <span className="settings-badge is-mono" title={t("harness.installed", { version: displayHarnessVersion(result.status.version) })}>{displayHarnessVersion(result.status.version)}</span> : <span className="settings-badge" data-tone={result?.error ? "error" : "warn"}>{result?.error ? t("harness.unavailable") : detection ? t("harness.unchecked") : t("harness.detecting")}</span>}{newVersion && <span className="settings-badge harness-new-version" data-tone="warn" title={t("harness.newVersion", { version: newVersion })}>↑ {newVersion}</span>}</span></span></button></div>
				<div className="harness-row-end">
					<div className="harness-upgrade-content" data-update={newVersion ? "true" : undefined}><Button size="compact" title={newVersion ? t("harness.newVersion", { version: newVersion }) : undefined} disabled={!!pending || !result?.status} loading={pending === `${engine}:upgrade`} onClick={() => void upgrade(engine)}><Icon name="upgrade" size={15} />{t("harness.upgrade")}</Button></div>
					<button type="button" role="switch" className="harness-toggle" aria-label={t("harness.enable", { name: displayNames[engine] })} aria-checked={saved.enabled[engine]} disabled={!!pending} onClick={() => setEnabled(engine, !saved.enabled[engine])}><span /></button>
				</div>
			</div>;
		})}</div>
		{editing && <Dialog className="harness-editor" aria-label={t("harness.settings", { name: names[editing] })} pending={!!pending} onClose={closeEditor} returnFocusSelector={`[data-harness-settings="${editing}"]`}>
			<header className="harness-editor-header"><div className="harness-identity"><HarnessMark engine={editing} size={24} /><h3>{t("harness.settings", { name: displayNames[editing] })}</h3></div><IconButton variant="ghost" aria-label={t("harness.close")} disabled={!!pending} onClick={closeEditor}><Icon name="close" size={18} /></IconButton></header>
			<div className="harness-editor-actions">{saved.defaultEngine !== editing && <Button size="compact" disabled={!!pending || !saved.enabled[editing]} onClick={() => setDefault(editing)}>{t("harness.makeDefault")}</Button>}{editing === "pi" && <Button size="compact" disabled={!!pending || dirty} onClick={() => { closeEditor(); onManageProviders(); }}>{t("harness.manage")}</Button>}</div>
			<p className="settings-row-hint">{editing === "claude" ? t("harness.claudeHint") : editing === "pi" ? t("harness.piHint") : t("harness.codexHint")}</p>
			<label className="settings-row-title" htmlFor={`harness-${editing}-path`}>{t("harness.path")}</label>
			<Input id={`harness-${editing}-path`} value={draft[editKey]} placeholder={editing === "claude" ? t("harness.claudePath") : editing === "pi" ? t("harness.piPath") : t("harness.codexPath")} disabled={!!pending} onChange={event => { setDraft(previous => ({ ...previous, [editKey]: event.target.value })); setError(undefined); setNotice(undefined); }} />
			{editResult?.status && <div className="harness-detection" role="status"><span>{editResult.status.version}</span><code>{editResult.status.path}</code></div>}
			{editResult?.error && !error && <p className="form-error" role="alert">{renderMessage(editResult.error)}</p>}
			{editing === "codex" && <div className="harness-auth"><Button size="compact" disabled={!!pending} loading={pending === "codex:auth"} onClick={() => void detectAuth()}>{t("harness.checkAuth")}</Button>{auth?.path === editPathValue && <p role={auth.error ? "alert" : "status"} className={auth.error ? "form-error" : "settings-row-hint"}>{renderText(auth.message)}</p>}</div>}
			{notice && <p role="status" className="settings-deferred">{renderText(notice)}</p>}{error && <p role="alert" className="form-error">{renderText(error)}</p>}
			<footer className="harness-editor-footer"><span className="settings-row-hint">{t("harness.pathHint")}</span><div><Button disabled={!!pending} onClick={() => void detect(editing, false)} loading={pending === `${editing}:detect`}>{t("harness.detect")}</Button><Button variant="primary" disabled={!!pending || saved[editKey] === editPathValue} onClick={() => void detect(editing, true)} loading={pending === `${editing}:save`}>{t("harness.savePath")}</Button></div></footer>
		</Dialog>}
		{!editing && notice && <p role="status" className="settings-deferred">{renderText(notice)}</p>}{!editing && error && <p role="alert" className="form-error">{renderText(error)}</p>}
	</section>;
});
