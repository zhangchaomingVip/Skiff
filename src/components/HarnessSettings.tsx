import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { HARNESS_CONFIG_EVENT, readHarnessConfig, writeHarnessConfig, type HarnessKind } from "../chat/harnessConfig";
import { CodexRpc } from "../rpc/CodexRpc";
import { record } from "../chat/codexState";
import { Button, Input, Select } from "./ui";
import type { SettingsEditorHandle } from "./settingsEditor";

interface HarnessStatus { path: string; version: string }
interface Detection { path: string; status?: HarnessStatus; error?: string }
const pathKey = (engine: HarnessKind) => engine === "pi" ? "piPath" : "codexPath";
const names = { pi: "pi", codex: "Codex CLI" };

export const HarnessSettings = forwardRef<SettingsEditorHandle, { onLockChange: (locked: boolean, pending: boolean) => void; onManageProviders: () => void }>(function HarnessSettings({ onLockChange, onManageProviders }, ref) {
	const [saved, setSaved] = useState(readHarnessConfig);
	const [draft, setDraft] = useState(readHarnessConfig);
	const [detections, setDetections] = useState<Partial<Record<HarnessKind, Detection>>>({});
	const [pending, setPending] = useState<string>();
	const [notice, setNotice] = useState<string>();
	const [error, setError] = useState<string>();
	const [auth, setAuth] = useState<{ path: string; message: string; error?: boolean }>();
	const live = useRef(true);
	const busy = useRef(false);
	const dirty = saved.piPath !== draft.piPath.trim() || saved.codexPath !== draft.codexPath.trim();
	useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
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
		} catch (reason) {
			if (live.current) { setDetections(previous => ({ ...previous, [engine]: { path, error: String(reason) } })); setError(save ? `路径未保存：${String(reason)}` : undefined); }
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
	return <section className="settings-page" aria-labelledby="harness-title">
		<h2 id="harness-title">对话引擎（Harness）</h2>
		<p className="muted">选择执行对话的 CLI，并管理本机程序路径。路径修改在下次连接时生效。</p>
		<div className="settings-group"><div className="settings-row">
			<div className="settings-row-text"><label className="settings-row-title" htmlFor="harness-default">默认引擎</label><span className="settings-row-hint">仅影响之后新建的对话；已有对话保留原引擎。</span></div>
			<Select id="harness-default" value={saved.defaultEngine} disabled={!!pending} onChange={event => setDefault(event.target.value as HarnessKind)}><option value="pi">pi</option><option value="codex">Codex CLI</option></Select>
		</div></div>
		{(["pi", "codex"] as const).map(engine => {
			const key = pathKey(engine), path = draft[key].trim(), detection = detections[engine];
			const result = detection?.path === path ? detection : undefined;
			return <div className="settings-group" aria-label={`${names[engine]} 设置`} key={engine}>
				<div className="settings-row is-stacked">
					<div className="settings-row-text"><span className="settings-row-title">{names[engine]}</span><span className="settings-row-hint">{engine === "pi" ? "模型、供应商和提示词在 Skiff 中配置。认证状态取决于所选供应商，可在供应商设置中测试连接。" : "使用 Codex CLI 自己的登录和提供商配置；模型与推理强度可在对话中选择。"}</span></div>
					{engine === "pi" && <div><Button variant="ghost" disabled={!!pending} onClick={onManageProviders}>管理供应商</Button></div>}
					<label className="settings-row-title" htmlFor={`harness-${engine}-path`}>程序路径（留空自动检测）</label>
					<div className="browser-path-row"><Input id={`harness-${engine}-path`} value={draft[key]} placeholder={engine === "pi" ? "pi 或 pi.cmd" : "codex.exe 或 codex.cmd"} disabled={!!pending} onChange={event => { setDraft(previous => ({ ...previous, [key]: event.target.value })); setError(undefined); setNotice(undefined); }} />
						<Button disabled={!!pending} onClick={() => void detect(engine, false)} loading={pending === `${engine}:detect`}>检测程序</Button>
						<Button variant="primary" disabled={!!pending || saved[key] === path} onClick={() => void detect(engine, true)} loading={pending === `${engine}:save`}>保存路径</Button>
					</div>
					{result?.status ? <div className="settings-row-text" role="status"><span>已检测：{result.status.version}</span><code className="browser-settings-path">{result.status.path}</code></div> : result?.error ? <p className="form-error" role="alert">{result.error}</p> : <p className="settings-row-hint">程序尚未检测。检测不会保存路径。</p>}
					{engine === "codex" && <><div className="browser-path-row"><Button disabled={!!pending} loading={pending === "codex:auth"} onClick={() => void detectAuth()}>检测认证状态</Button><span className="settings-row-hint">使用当前填写的路径，不修改 CLI 配置。</span></div>{auth?.path === path ? <p role={auth.error ? "alert" : "status"} className={auth.error ? "form-error" : "settings-row-hint"}>{auth.message}</p> : <p className="settings-row-hint">认证状态尚未检测。</p>}</>}
				</div>
			</div>;
		})}
		{notice && <p role="status" className="settings-deferred">{notice}</p>}{error && <p role="alert" className="form-error">{error}</p>}
	</section>;
});
