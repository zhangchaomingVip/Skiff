import { useState, type FormEvent, type KeyboardEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { WebSearchControls, WebSearchEngine, WebSearchProvider } from "../chat/webSearch";
import { Button, IconButton, Input } from "./ui";
import { Icon } from "./Icon";

/**
 * Vendor consoles open in the system browser: in the desktop window an `_blank`
 * link would try to spawn a webview instead of leaving the app.
 */
const openLink = (url: string) => void invoke("open_url", { url }).catch(() => { window.open(url, "_blank", "noreferrer"); });

interface ProviderCopy {
	label: string;
	/** Request host, shown as the row's third column; the self-built engine has none. */
	host?: string;
	/** Address the engine hands out keys from; the self-built engine has none. */
	keyUrl?: string;
	placeholder?: string;
	/** The self-built engine is configured by address first, key second. */
	needsBaseUrl?: boolean;
}

const PROVIDER_COPY: Record<WebSearchProvider, ProviderCopy> = {
	tavily: { label: "Tavily", host: "api.tavily.com", keyUrl: "https://app.tavily.com", placeholder: "tvly-…" },
	exa: { label: "Exa", host: "api.exa.ai", keyUrl: "https://dashboard.exa.ai/api-keys", placeholder: "exa-…" },
	deepseek: { label: "DeepSeek", host: "api.deepseek.com", keyUrl: "https://platform.deepseek.com/api_keys", placeholder: "sk-…" },
	custom: { label: "自建", placeholder: "可选，反向代理要求时填写", needsBaseUrl: true },
};

/**
 * One row's live state as the three facts a user compares between engines: what
 * it talks to, which credential is stored, and whether the last check passed.
 * The row is a single line, so the state lives in columns rather than a sub-line.
 */
function engineState(engine: WebSearchEngine, search: WebSearchControls): { tone: "ready" | "pending" | "error"; credential: string; credentialTitle?: string; host?: string; hostTone?: "warn"; badge?: { tone: string; label: string } } {
	const copy = PROVIDER_COPY[engine.provider];
	const validation = search.validations[engine.provider];
	const key = engine.keyHint ? `Key ${engine.keyHint}` : undefined;
	const badge = search.validating === engine.provider
		? { tone: "idle", label: "验证中…" }
		: validation && !validation.ok
			? { tone: "error", label: "验证失败" }
			: validation?.ok ? { tone: "ok", label: "验证通过" } : undefined;
	if (!engine.configured) return { tone: "pending", credential: copy.needsBaseUrl ? "未配置接口地址" : "未配置 API Key", host: copy.host, badge };
	if (copy.needsBaseUrl) return { tone: validation && !validation.ok ? "error" : "ready", credential: engine.baseUrl ?? "", credentialTitle: engine.baseUrl, host: undefined, badge };
	return { tone: validation && !validation.ok ? "error" : "ready", credential: key ?? "未配置 API Key", host: copy.host, badge };
}

export function WebSearchSettings({ search }: { search: WebSearchControls }) {
	// Only one detail is open at a time: the list stays a list, the way a Wi-Fi
	// sheet swaps its list for one network's page.
	const [open, setOpen] = useState<WebSearchProvider>();
	const [apiKey, setApiKey] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [editing, setEditing] = useState(false);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string>();

	const editable = !pending && !search.busy && !search.validating;
	const active = search.available && search.configured && search.validations[search.provider]?.ok !== false && search.enabled;
	const openEngine = search.engines.find((engine) => engine.provider === open);
	const copy = open ? PROVIDER_COPY[open] : undefined;
	// A first save happens before the key exists, a save in flight must not flip the
	// form into its read-only view, and an engine addressed by URL may never have a
	// key at all: only a stored key is shown as dots.
	const hasKey = !!openEngine?.keyHint;
	const editingKey = pending || editing || !hasKey;

	const showEngine = (provider: WebSearchProvider) => {
		const engine = search.engines.find((row) => row.provider === provider);
		setApiKey("");
		setBaseUrl(engine?.baseUrl ?? "");
		setEditing(false);
		setError(undefined);
		setOpen((current) => (current === provider ? undefined : provider));
	};

	/** Tapping a row joins a configured engine, or opens its form when it has none. */
	const choose = (engine: WebSearchEngine) => {
		if (!engine.configured || engine.provider === search.provider) {
			showEngine(engine.provider);
			return;
		}
		setOpen(undefined);
		void search.select(engine.provider);
	};

	const moveToSibling = (event: KeyboardEvent<HTMLDivElement>) => {
		if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
		const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
		if (!rows.length) return;
		event.preventDefault();
		const index = rows.findIndex((row) => row === document.activeElement);
		const next = event.key === "Home" ? 0
			: event.key === "End" ? rows.length - 1
				: (index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
		rows[next].focus();
		rows[next].click();
	};

	const save = async (event: FormEvent) => {
		event.preventDefault();
		if (!editable || !open || !copy) return;
		const needsBase = !!copy.needsBaseUrl;
		if (needsBase && !baseUrl.trim()) { setError("请填写自建接口地址"); return; }
		// A saved key stays untouched unless the field was revealed for a replacement.
		const nextKey = editingKey ? apiKey : undefined;
		if (!needsBase && !nextKey?.trim()) return;
		setPending(true);
		setError(undefined);
		try {
			await search.save({ provider: open, apiKey: nextKey, baseUrl: needsBase ? baseUrl : undefined });
			setApiKey("");
			setEditing(false);
		} catch (e) {
			setError(String(e));
		} finally {
			setPending(false);
		}
	};

	const clear = async (provider: WebSearchProvider) => {
		if (!editable) return;
		setPending(true);
		setError(undefined);
		try {
			await search.clear(provider);
			setApiKey("");
			setEditing(false);
		} catch (e) {
			setError(String(e));
		} finally {
			setPending(false);
		}
	};

	const cancelEdit = () => { setApiKey(""); setEditing(false); setError(undefined); };

	// 已保存的 Key 只以掩码示人，尾号来自 Rust 返回的 hint（`…6d93`）。
	const mask = (hint?: string) => `${"•".repeat(12)}${(hint ?? "").replace(/^…/, "")}`;
	// The switch is the setting itself, so it follows `enabled` and not whether the
	// engine happens to work right now; a chip next to it explains anything that is
	// off, and says nothing at all when the search is simply running.
	const problem = !search.available
		? search.extensionInstalled
			? { tone: "pending", label: "扩展待重载" }
			: { tone: "missing", label: "扩展未安装" }
		: !search.enabled
			? undefined
			: search.validations[search.provider]?.ok === false
				? { tone: "error", label: "Key 验证失败" }
				: !search.configured
					? { tone: "pending", label: "未配置 Key" }
					: !active
						? { tone: "pending", label: "当前对话未生效" }
						: undefined;

	return <div className="web-search-settings">
		<div className="settings-group">
			<div className="settings-row">
				<h3 id="websearch-title" className="settings-row-title">联网搜索</h3>
				<div className="web-search-toggle">
					{/* The repair action shares the header line with the state it repairs,
					    so a broken install costs no extra row of empty space. */}
					{search.statusLoaded && !search.available && <Button variant="ghost" size="compact" loading={search.busy} disabled={!editable} onClick={() => void search.install()}>
						{search.busy ? "处理中…" : search.extensionInstalled ? "重新加载扩展" : "安装扩展"}
					</Button>}
					<span role="status">
						{search.statusLoaded && problem && <span className="web-search-chip" data-state={problem.tone}><span className="web-search-dot" aria-hidden="true" />{problem.label}</span>}
					</span>
					<label className="switch" title={search.enabled ? "关闭联网搜索" : "开启联网搜索"}>
						<input id="web-search-enabled" type="checkbox" aria-labelledby="websearch-title" checked={search.enabled} disabled={!search.statusLoaded || !editable} onChange={(event) => void search.toggle(event.target.checked)} />
						<span className="slider" />
					</label>
				</div>
			</div>
			{/* The switch owns the whole section: with it off there is nothing to pick, so
			    the engine list folds away instead of sitting under a dead parent. */}
			{search.statusLoaded && search.enabled && <div className="settings-inset web-search-engines" role="radiogroup" aria-label="搜索引擎" onKeyDown={moveToSibling}>
				{search.engines.map((engine) => {
					const rowCopy = PROVIDER_COPY[engine.provider];
					const state = engineState(engine, search);
					const selected = search.provider === engine.provider;
					const expanded = open === engine.provider;
					const engineValidation = search.validations[engine.provider];
					return <div key={engine.provider} className="web-search-engine" data-selected={selected || undefined}>
						<div className="web-search-engine-row">
							<button type="button" role="radio" aria-checked={selected} data-state={state.tone} className="web-search-engine-select" disabled={!editable && engine.configured} onClick={() => choose(engine)}>
								<span className="settings-radio" aria-hidden="true" />
								<span className="web-search-engine-name">{rowCopy.label}</span>
								<span className="web-search-engine-credential" data-empty={engine.configured ? undefined : "true"} title={state.credentialTitle ?? state.credential}>{state.credential}</span>
								{/* The host slot is always rendered so the fourth column never shifts rows
								    that have no host of their own. */}
								<span className="web-search-engine-host" title={state.host}>{state.host ?? ""}</span>
								{state.badge && <span className="settings-badge" data-tone={state.badge.tone} role="status">{state.badge.label}</span>}
							</button>
							<IconButton className="web-search-engine-info" variant="ghost" size="compact" aria-label={`${rowCopy.label} 设置`} aria-expanded={expanded} onClick={() => showEngine(engine.provider)}>
								<Icon name="chevron" size={16} />
							</IconButton>
						</div>
					{expanded && <form className="web-search-engine-detail" onSubmit={(event) => void save(event)}>
						{rowCopy.needsBaseUrl && <div className="web-search-field">
							<label className="settings-row-title" htmlFor="web-search-base">接口地址</label>
							<Input id="web-search-base" type="text" autoComplete="off" placeholder="http://127.0.0.1:8080"
								value={baseUrl} disabled={!editable} onChange={(event) => setBaseUrl(event.target.value)} />
							<p className="web-search-note">按 SearXNG 的 <code>GET /search?format=json</code> 调用；SearXNG 需在 settings.yml 的 search.formats 里加上 json。</p>
						</div>}
						<div className="web-search-field">
							<div className="web-search-key-heading">
								<label className="settings-row-title" htmlFor="web-search-key">{rowCopy.label} API Key{rowCopy.needsBaseUrl && "（可选）"}</label>
								{rowCopy.keyUrl
									? <a href={rowCopy.keyUrl} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); openLink(rowCopy.keyUrl!); }}>获取 Key（含免费额度）↗</a>
									: <span className="web-search-note">反向代理要求鉴权时才需要</span>}
							</div>
							<div className="web-search-key-row">
								<div className="web-search-key-field">
									<Input id="web-search-key" type={editingKey ? "password" : "text"} autoComplete="off"
										className={editingKey ? undefined : "web-search-key-masked"} placeholder={rowCopy.placeholder}
										readOnly={!editingKey} value={editingKey ? apiKey : mask(engine.keyHint)} disabled={!editable}
										onFocus={() => { if (!editingKey && editable) setEditing(true); }} onChange={(event) => setApiKey(event.target.value)} />
									{!editingKey && !rowCopy.needsBaseUrl && <IconButton className="web-search-key-clear" variant="ghost" size="compact"
										aria-label="清除已保存的 Key" onClick={() => void clear(engine.provider)} disabled={!editable}><Icon name="close" size={14} /></IconButton>}
								</div>
								{editingKey
									? <>
										<Button type="submit" variant="primary" size="compact" loading={pending} disabled={!editable || (rowCopy.needsBaseUrl ? !baseUrl.trim() : !apiKey.trim())}>
											{pending ? "保存中…" : selected ? "保存" : "保存并启用"}
										</Button>
										{hasKey && <Button variant="ghost" size="compact" onClick={cancelEdit} disabled={!editable}>取消</Button>}
									</>
									: <Button variant="secondary" size="compact" aria-label="测试已保存的 Key"
										onClick={() => void search.verify(engine.provider)} loading={search.validating === engine.provider} disabled={!editable}>
										{search.validating === engine.provider ? "测试中…" : "测试"}
									</Button>
								}
							</div>
							{engineValidation && <p className="web-search-message" data-state={engineValidation.ok ? "ready" : "error"} role="status">
								{engineValidation.ok ? `✓ ${engineValidation.message}` : `✗ ${engineValidation.message}`}
							</p>}
							{/* The self-built engine is held together by its address, so forgetting it
							    needs an explicit action rather than a cross inside the key field. */}
							{rowCopy.needsBaseUrl && engine.configured && <div>
								<Button variant="ghost" size="compact" onClick={() => void clear(engine.provider)} disabled={!editable} loading={pending}>清除配置</Button>
							</div>}
						</div>
					</form>}
				</div>;
			})}
			</div>}
		</div>
		{(error || search.error) && <p className="form-error" role="alert">{error || search.error}</p>}
	</div>;
}
