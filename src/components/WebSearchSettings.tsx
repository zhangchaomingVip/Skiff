import { useTranslation } from "../i18n/react";
import { renderMessage } from "../i18n/message";
import { Trans } from "react-i18next";
import type { TFunction } from "i18next";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { invoke } from "../rpc/invoke";
import type { WebSearchControls, WebSearchEngine, WebSearchProvider } from "../chat/webSearch";
import { Button, IconButton, Input } from "./ui";
import { Icon } from "./Icon";

/**
 * Vendor consoles open in the system browser: in the desktop window an `_blank`
 * link would try to spawn a webview instead of leaving the app.
 */
const openLink = (url: string) => void invoke("open_url", { url }).catch(() => { window.open(url, "_blank", "noreferrer"); });

interface ProviderCopy {
	label?: string;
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
	custom: { needsBaseUrl: true },
};

/**
 * One row's live state as the three facts a user compares between engines: what
 * it talks to, which credential is stored, and whether the last check passed.
 * The row is a single line, so the state lives in columns rather than a sub-line.
 */
function engineState(engine: WebSearchEngine, search: WebSearchControls, t: TFunction<"preferences">): { tone: "ready" | "pending" | "error"; credential: string; credentialTitle?: string; host?: string; hostTone?: "warn"; badge?: { tone: string; label: string } } {
	const copy = PROVIDER_COPY[engine.provider];
	const validation = search.validations[engine.provider];
	const key = engine.keyHint ? `Key ${engine.keyHint}` : undefined;
	const badge = search.validating === engine.provider
		? { tone: "idle", label: t("webSearch.validating") }
		: validation && !validation.ok
			? { tone: "error", label: t("webSearch.invalid") }
			: validation?.ok ? { tone: "ok", label: t("webSearch.valid") } : undefined;
	if (!engine.configured) return { tone: "pending", credential: copy.needsBaseUrl ? t("webSearch.missingBase") : t("webSearch.missingKey"), host: copy.host, badge };
	if (copy.needsBaseUrl) return { tone: validation && !validation.ok ? "error" : "ready", credential: engine.baseUrl ?? "", credentialTitle: engine.baseUrl, host: undefined, badge };
	return { tone: validation && !validation.ok ? "error" : "ready", credential: key ?? t("webSearch.missingKey"), host: copy.host, badge };
}

export function WebSearchSettings({ search }: { search: WebSearchControls }) {
	const { t } = useTranslation("preferences");
	const providerLabel = (provider: WebSearchProvider) => PROVIDER_COPY[provider].label ?? t("webSearch.custom");
	// Only one detail is open at a time: the list stays a list, the way a Wi-Fi
	// sheet swaps its list for one network's page.
	const [open, setOpen] = useState<WebSearchProvider>();
	const [apiKey, setApiKey] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [editing, setEditing] = useState(false);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<{ kind: "baseRequired" } | { kind: "raw"; detail: string }>();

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
		if (needsBase && !baseUrl.trim()) { setError({ kind: "baseRequired" }); return; }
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
			setError({ kind: "raw", detail: String(e) });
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
			setError({ kind: "raw", detail: String(e) });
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
			? { tone: "pending", label: t("webSearch.reloadRequired") }
			: { tone: "missing", label: t("webSearch.missingExtension") }
		: !search.enabled
			? undefined
			: search.validations[search.provider]?.ok === false
				? { tone: "error", label: t("webSearch.keyFailed") }
				: !search.configured
					? { tone: "pending", label: t("webSearch.noKey") }
					: !active
						? { tone: "pending", label: t("webSearch.inactive") }
						: undefined;

	return <div className="web-search-settings">
		<div className="settings-group">
			<div className="settings-row">
				<h3 id="websearch-title" className="settings-row-title">{t("webSearch.title")}</h3>
				<div className="web-search-toggle">
					{/* The repair action shares the header line with the state it repairs,
					    so a broken install costs no extra row of empty space. */}
					{search.statusLoaded && !search.available && <Button variant="ghost" size="compact" loading={search.busy} disabled={!editable} onClick={() => void search.install()}>
						{search.busy ? t("webSearch.working") : search.extensionInstalled ? t("webSearch.reload") : t("webSearch.install")}
					</Button>}
					<span role="status">
						{search.statusLoaded && problem && <span className="web-search-chip" data-state={problem.tone}><span className="web-search-dot" aria-hidden="true" />{problem.label}</span>}
					</span>
					<label className="switch" title={search.enabled ? t("webSearch.disable") : t("webSearch.enable")}>
						<input id="web-search-enabled" type="checkbox" aria-labelledby="websearch-title" checked={search.enabled} disabled={!search.statusLoaded || !editable} onChange={(event) => void search.toggle(event.target.checked)} />
						<span className="slider" />
					</label>
				</div>
			</div>
			{/* The switch owns the whole section: with it off there is nothing to pick, so
			    the engine list folds away instead of sitting under a dead parent. */}
			{search.statusLoaded && search.enabled && <div className="settings-inset web-search-engines" role="radiogroup" aria-label={t("webSearch.engines")} onKeyDown={moveToSibling}>
				{search.engines.map((engine) => {
					const rowCopy = PROVIDER_COPY[engine.provider];
					const state = engineState(engine, search, t);
					const selected = search.provider === engine.provider;
					const expanded = open === engine.provider;
					const engineValidation = search.validations[engine.provider];
					return <div key={engine.provider} className="web-search-engine" data-selected={selected || undefined}>
						<div className="web-search-engine-row">
							<button type="button" role="radio" aria-checked={selected} data-state={state.tone} className="web-search-engine-select" disabled={!editable && engine.configured} onClick={() => choose(engine)}>
								<span className="settings-radio" aria-hidden="true" />
								<span className="web-search-engine-name">{providerLabel(engine.provider)}</span>
								<span className="web-search-engine-credential" data-empty={engine.configured ? undefined : "true"} title={state.credentialTitle ?? state.credential}>{state.credential}</span>
								{/* The host slot is always rendered so the fourth column never shifts rows
								    that have no host of their own. */}
								<span className="web-search-engine-host" title={state.host}>{state.host ?? ""}</span>
								{state.badge && <span className="settings-badge" data-tone={state.badge.tone} role="status">{state.badge.label}</span>}
							</button>
							<IconButton className="web-search-engine-info" variant="ghost" size="compact" aria-label={t("webSearch.engineSettings", { name: providerLabel(engine.provider) })} aria-expanded={expanded} onClick={() => showEngine(engine.provider)}>
								<Icon name="chevron" size={16} />
							</IconButton>
						</div>
					{expanded && <form className="web-search-engine-detail" onSubmit={(event) => void save(event)}>
						{rowCopy.needsBaseUrl && <div className="web-search-field">
							<label className="settings-row-title" htmlFor="web-search-base">{t("webSearch.endpoint")}</label>
							<Input id="web-search-base" type="text" autoComplete="off" placeholder="http://127.0.0.1:8080"
								value={baseUrl} disabled={!editable} onChange={(event) => setBaseUrl(event.target.value)} />
							<p className="web-search-note"><Trans ns="preferences" i18nKey="webSearch.searxng" components={{ code: <code /> }} /></p>
						</div>}
						<div className="web-search-field">
							<div className="web-search-key-heading">
								<label className="settings-row-title" htmlFor="web-search-key">{t(rowCopy.needsBaseUrl ? "webSearch.optionalKey" : "webSearch.apiKey", { name: providerLabel(engine.provider) })}</label>
								{rowCopy.keyUrl
									? <a href={rowCopy.keyUrl} target="_blank" rel="noreferrer" onClick={(event) => { event.preventDefault(); openLink(rowCopy.keyUrl!); }}>{t("webSearch.getKey")}</a>
									: <span className="web-search-note">{t("webSearch.proxyOnly")}</span>}
							</div>
							<div className="web-search-key-row">
								<div className="web-search-key-field">
									<Input id="web-search-key" type={editingKey ? "password" : "text"} autoComplete="off"
										className={editingKey ? undefined : "web-search-key-masked"} placeholder={rowCopy.needsBaseUrl ? t("webSearch.optionalPlaceholder") : rowCopy.placeholder}
										readOnly={!editingKey} value={editingKey ? apiKey : mask(engine.keyHint)} disabled={!editable}
										onFocus={() => { if (!editingKey && editable) setEditing(true); }} onChange={(event) => setApiKey(event.target.value)} />
									{!editingKey && !rowCopy.needsBaseUrl && <IconButton className="web-search-key-clear" variant="ghost" size="compact"
										aria-label={t("webSearch.clearKey")} onClick={() => void clear(engine.provider)} disabled={!editable}><Icon name="close" size={14} /></IconButton>}
								</div>
								{editingKey
									? <>
										<Button type="submit" variant="primary" size="compact" loading={pending} disabled={!editable || (rowCopy.needsBaseUrl ? !baseUrl.trim() : !apiKey.trim())}>
											{pending ? t("webSearch.saving") : selected ? t("webSearch.save") : t("webSearch.saveEnable")}
										</Button>
										{hasKey && <Button variant="ghost" size="compact" onClick={cancelEdit} disabled={!editable}>{t("webSearch.cancel")}</Button>}
									</>
									: <Button variant="secondary" size="compact" aria-label={t("webSearch.testSaved")}
										onClick={() => void search.verify(engine.provider)} loading={search.validating === engine.provider} disabled={!editable}>
										{search.validating === engine.provider ? t("webSearch.testing") : t("webSearch.test")}
									</Button>
								}
							</div>
							{engineValidation && <p className="web-search-message" data-state={engineValidation.ok ? "ready" : "error"} role="status">
								{engineValidation.ok ? `✓ ${renderMessage(engineValidation.message)}` : `✗ ${renderMessage(engineValidation.message)}`}
							</p>}
							{/* The self-built engine is held together by its address, so forgetting it
							    needs an explicit action rather than a cross inside the key field. */}
							{rowCopy.needsBaseUrl && engine.configured && <div>
								<Button variant="ghost" size="compact" onClick={() => void clear(engine.provider)} disabled={!editable} loading={pending}>{t("webSearch.clear")}</Button>
							</div>}
						</div>
					</form>}
				</div>;
			})}
			</div>}
		</div>
		{(error || search.error) && <p className="form-error" role="alert">{error ? error.kind === "baseRequired" ? t("webSearch.baseRequired") : renderMessage(error.detail) : renderMessage(search.error)}</p>}
	</div>;
}
