import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CodexRpc, codexPath } from "../rpc/CodexRpc";
import { record } from "../chat/codexState";
import { Button, Input } from "./ui";

export function CodexSettings() {
	const [path, setPath] = useState(codexPath() ?? "");
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState<string>();
	const [error, setError] = useState<string>();
	const live = useRef(true);
	useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
	const detect = async () => {
		if (busy) return;
		setBusy(true); setError(undefined); setStatus(undefined);
		const rpc = new CodexRpc();
		try {
			const version = await invoke<string>("codex_status", { codexPath: path.trim() || null });
			localStorage.setItem("skiff.codex.path", path.trim());
			const { path: cwd } = await invoke<{ path: string }>("get_workspace_directory");
			await rpc.start(cwd);
			const result = await rpc.request<Record<string, unknown>>("account/read", { refreshToken: false });
			const account = record(result.account);
			if (live.current) setStatus(`${version} · ${account.type ? `已配置认证（${String(account.type)}）` : result.requiresOpenaiAuth === false ? "使用自定义提供商认证" : "尚未登录，请运行 codex login"}。路径已保存，下次连接生效。`);
		} catch (reason) { if (live.current) setError(String(reason)); }
		finally { await rpc.stop().catch(() => undefined); if (live.current) setBusy(false); }
	};
	return <div className="settings-group" aria-label="Codex CLI 设置">
		<div className="settings-row is-stacked"><div className="settings-row-text"><h3>Codex CLI</h3><p className="settings-row-hint">新对话可选择 Codex。请先安装 Codex CLI 并完成配置或登录；模型、提供商和权限由 Codex 管理。</p></div>
		<label htmlFor="codex-path">程序路径（留空自动检测）</label><Input id="codex-path" value={path} placeholder="codex.exe 或 codex.cmd" disabled={busy} onChange={event => setPath(event.target.value)} />
		<Button disabled={busy} onClick={() => void detect()}>{busy ? "检测中…" : "检测并保存"}</Button>
		{status && <p role="status">{status}</p>}{error && <p role="alert">{error}</p>}
		<p className="settings-row-hint">下方的提示词和标题模型仅用于 pi 对话。Codex 使用自己的配置目录与指令。</p></div>
	</div>;
}
