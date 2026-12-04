//! Web search configuration and the bundled `pi` extension that powers it.
//!
//! Skiff owns three pieces here:
//!  - `<pi dir>/extensions/web-search.js` — the pi extension registering the
//!    `web_search` tool and the `/web on|off` command (source is embedded in
//!    the binary so upgrades always ship the matching version).
//!  - `<pi dir>/skiff-web-search.json` — the selected engine plus one
//!    credential per engine, written by Skiff. Engines are `tavily` | `exa` |
//!    `deepseek` | `custom`; every engine keeps its own key so switching back
//!    never asks again. `custom` is the self-built engine: it is addressed by
//!    URL and its key is optional, which makes "configured" mean "has an
//!    address" for that engine only. A legacy bare `apiKey` from before engines
//!    existed counts as the Tavily key. The `read_url` tool has no switch of its
//!    own: it follows the web search toggle, reads through the active engine
//!    when that engine can read pages (Exa Contents, Tavily Extract, DeepSeek
//!    Fetch) and falls back to a plain local fetch otherwise.
//!  - `<pi dir>/skiff-web-search-state.json` — written by the extension; holds
//!    whether the tool should be active so forks and restarts keep the choice.
//!
//! Keys are write-only: no command ever returns them, only a short hint.

use std::fs;
use std::path::Path;
use serde::Serialize;
use serde_json::{json, Value};

const EXTENSION_SOURCE: &str = include_str!("pi_extensions/web_search.js");
const EXTENSION_NAME: &str = "web-search.js";
const KEY_FILE: &str = "skiff-web-search.json";
const STATE_FILE: &str = "skiff-web-search-state.json";
/// Order shown in settings: the two general engines, then the Chinese one,
/// then whatever the user hosts themselves.
const ENGINES: [&str; 4] = ["tavily", "exa", "deepseek", "custom"];

struct EngineSpec {
	label: &'static str,
	/// Field in `skiff-web-search.json` that stores this engine's API key.
	key_field: &'static str,
	/// The self-built engine is addressed by URL: the URL decides whether it is
	/// configured and the key stays optional.
	url_addressed: bool,
}

fn engine_spec(provider: &str) -> Option<EngineSpec> {
	Some(match provider {
		"tavily" => EngineSpec { label: "Tavily", key_field: "tavilyApiKey", url_addressed: false },
		"exa" => EngineSpec { label: "Exa", key_field: "exaApiKey", url_addressed: false },
		"deepseek" => EngineSpec { label: "DeepSeek", key_field: "deepseekApiKey", url_addressed: false },
		"custom" => EngineSpec { label: "自建", key_field: "customApiKey", url_addressed: true },
		_ => return None,
	})
}

fn engine_label(provider: &str) -> &'static str {
	engine_spec(provider).map(|spec| spec.label).unwrap_or("Tavily")
}

/// One row of the engine list: everything the picker needs to render it without
/// asking Rust again.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSearchEngine {
	provider: String,
	/// Whether the row can run: a key for hosted engines, an address for the
	/// self-built one.
	configured: bool,
	key_hint: Option<String>,
	base_url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSearchStatus {
	agent_dir: Option<String>,
	/// Currently selected engine; the key fields and validation follow it.
	provider: String,
	configured: bool,
	/// Trailing characters of the stored key, enough to tell keys apart.
	key_hint: Option<String>,
	/// Stored address of the self-built engine; empty for hosted engines.
	base_url: Option<String>,
	/// Whether the extension file is already installed and up to date.
	extension_installed: bool,
	/// Last value persisted by the extension through `/web on|off`.
	enabled: bool,
	/// Engines that can run right now, so callers can tell the list at a glance.
	configured_providers: Vec<String>,
	/// Every engine with its own state, in display order.
	engines: Vec<WebSearchEngine>,
}

/// Result of one live check. Validating is per engine and never changes the
/// selection, so the answer carries its own engine name.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebSearchValidation {
	provider: String,
	ok: bool,
	message: String,
}

fn read_json(path: &Path) -> Value {
	if !path.exists() { return json!({}); }
	let Ok(bytes) = fs::read(path) else { return json!({}) };
	serde_json::from_slice::<Value>(&bytes).unwrap_or_else(|_| json!({}))
}

fn write_json(path: &Path, value: &Value) -> Result<(), String> {
	// The settings page no longer shows the pi directory, so every failure names
	// the full path: a screenshot of the error is enough to locate the problem.
	let shown = path.display();
	let text = serde_json::to_string_pretty(value).map_err(|_| format!("序列化配置失败：{shown}"))?;
	let parent = path.parent().ok_or_else(|| format!("配置路径无效：{shown}"))?;
	fs::create_dir_all(parent).map_err(|e| format!("无法创建配置目录 {}：{e}", parent.display()))?;
	// Write-then-rename so an interrupted write cannot leave a half-written file.
	let temp = path.with_extension("json.tmp");
	fs::write(&temp, format!("{text}\n")).map_err(|e| format!("写入临时文件失败 {}：{e}", temp.display()))?;
	fs::rename(&temp, path).map_err(|e| format!("替换配置文件失败 {shown}：{e}"))?;
	Ok(())
}

/// Strict provider parse for writes; unknown names are rejected.
fn parse_provider(value: Option<&str>) -> Option<&'static str> {
	let name = value.map(str::trim)?;
	ENGINES.into_iter().find(|engine| *engine == name)
}

/// Lenient provider read for stored config; anything unknown falls back to Tavily.
fn read_provider(config: &Value) -> &'static str {
	parse_provider(config.get("provider").and_then(Value::as_str)).unwrap_or("tavily")
}

/// Reads one engine's stored key; a legacy bare `apiKey` counts as the Tavily key.
fn read_provider_key(config: &Value, provider: &str) -> Option<String> {
	let field = engine_spec(provider)?.key_field;
	let stored = config.get(field).and_then(Value::as_str);
	let legacy = if provider == "tavily" { config.get("apiKey").and_then(Value::as_str) } else { None };
	stored.or(legacy).map(str::trim).filter(|key| !key.is_empty()).map(str::to_string)
}

/// Reads the self-built engine's stored address. Hosted engines have none.
fn read_base_url(config: &Value, provider: &str) -> Option<String> {
	if !engine_spec(provider)?.url_addressed { return None; }
	config.get("customBaseUrl").and_then(Value::as_str).map(str::trim).filter(|url| !url.is_empty()).map(str::to_string)
}

/// An engine can run when it has what it needs: hosted engines a key, the
/// self-built one an address.
fn read_configured(config: &Value, provider: &str) -> bool {
	match engine_spec(provider) {
		Some(spec) if spec.url_addressed => read_base_url(config, provider).is_some(),
		Some(_) => read_provider_key(config, provider).is_some(),
		None => false,
	}
}

/// Last four characters, prefixed with an ellipsis; enough to tell two keys apart
/// without exposing either.
fn key_hint(key: Option<&String>) -> Option<String> {
	key.map(|value| {
		let tail: String = value.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
		format!("…{tail}")
	})
}

/// Normalizes a self-built endpoint: scheme required, no whitespace, no
/// credentials. A pasted `…/search` endpoint is trimmed back to its base because
/// the extension appends that path itself.
fn normalize_base_url(input: &str) -> Result<String, String> {
	let trimmed = input.trim().trim_end_matches('/');
	if trimmed.is_empty() { return Err("请填写自建接口地址，例如 http://127.0.0.1:8080".into()); }
	if trimmed.contains(char::is_whitespace) { return Err("自建接口地址不能包含空格".into()); }
	let lower = trimmed.to_ascii_lowercase();
	if !lower.starts_with("http://") && !lower.starts_with("https://") {
		return Err("自建接口地址必须以 http:// 或 https:// 开头".into());
	}
	let authority = lower.split_once("://").map(|(_, rest)| rest).unwrap_or("");
	if authority.is_empty() { return Err("自建接口地址缺少主机名".into()); }
	if authority.contains('@') { return Err("自建接口地址不能包含账号密码".into()); }
	let mut base = trimmed.to_string();
	for suffix in ["/search", "/search.json"] {
		if base.to_ascii_lowercase().ends_with(suffix) { base.truncate(base.len() - suffix.len()); }
	}
	let base = base.trim_end_matches('/').to_string();
	if base.split_once("://").map(|(_, rest)| rest.is_empty()).unwrap_or(true) {
		return Err("自建接口地址缺少主机名".into());
	}
	Ok(base)
}

fn client(engine: &str) -> Result<reqwest::Client, String> {
	reqwest::Client::builder()
		.timeout(std::time::Duration::from_secs(12))
		.build()
		.map_err(|e| format!("无法初始化 {engine} 请求：{e}"))
}

fn unreachable(engine: &str, error: &reqwest::Error) -> String {
	if error.is_timeout() {
		format!("连接 {engine} 超时，请检查网络后重试")
	} else {
		format!("无法连接到 {engine}，请检查网络后重试")
	}
}

/// Lightweight Tavily validation: call their API with a dummy query.
async fn validate_tavily_key(api_key: &str) -> Result<(), String> {
	let response = client("Tavily")?
		.post("https://api.tavily.com/search")
		.json(&json!({
			"api_key": api_key,
			"query": "Skiff API key validation",
			"max_results": 1,
			"search_depth": "basic"
		}))
		.send()
		.await
		.map_err(|e| unreachable("Tavily", &e))?;

	let status = response.status();
	if status.is_success() { return Ok(()); }
	if status.as_u16() == 401 || status.as_u16() == 403 {
		return Err("API Key 无效或无权访问 Tavily，请检查密钥和账户权限".into());
	}
	if status.as_u16() == 429 { return Err("Tavily 请求过于频繁，请稍后重试".into()); }
	Err(format!("Tavily 验证请求失败（HTTP {status}）"))
}

/// Cheapest deterministic Exa check: read one tiny URL instead of searching.
/// A search costs $0.007 per call, a one-page Contents read $0.001, and a bad
/// key still comes back as 401 so the verdict is identical.
async fn validate_exa_key(api_key: &str) -> Result<(), String> {
	let response = client("Exa")?
		.post("https://api.exa.ai/contents")
		.header("x-api-key", api_key)
		.json(&json!({ "ids": ["https://example.com"], "text": { "maxCharacters": 200 } }))
		.send()
		.await
		.map_err(|e| unreachable("Exa", &e))?;

	let status = response.status();
	if status.is_success() { return Ok(()); }
	if status.as_u16() == 401 || status.as_u16() == 403 {
		return Err("API Key 无效或无权访问 Exa，请检查密钥和账户权限".into());
	}
	if status.as_u16() == 429 { return Err("Exa 请求过于频繁，请稍后重试".into()); }
	Err(format!("Exa 验证请求失败（HTTP {status}）"))
}

/// DeepSeek bills ¥5 / 1000 successful searches and has no free endpoint that
/// also proves search entitlement, so the check spends one call: one result,
/// no page content. An empty result set is not billed.
async fn validate_deepseek_key(api_key: &str) -> Result<(), String> {
	let response = client("DeepSeek")?
		.post("https://api.deepseek.com/v1/tools/search")
		.header("authorization", format!("Bearer {api_key}"))
		.json(&json!({ "query": "Skiff API key validation", "count": 1, "need_content": false }))
		.send()
		.await
		.map_err(|e| unreachable("DeepSeek", &e))?;

	let status = response.status();
	if status.is_success() { return Ok(()); }
	match status.as_u16() {
		401 | 403 => Err("API Key 无效或无权使用 DeepSeek 搜索，请检查密钥和账户权限".into()),
		402 => Err("DeepSeek 账户余额不足，请充值后重试".into()),
		429 => Err("DeepSeek 请求过于频繁，请稍后重试".into()),
		_ => Err(format!("DeepSeek 验证请求失败（HTTP {status}）")),
	}
}

/// The self-built engine is checked against its own `format=json` endpoint, so a
/// wrong path, an unreachable host and a disabled JSON output all surface here
/// instead of at the first search.
async fn validate_custom(base_url: &str, api_key: Option<&str>) -> Result<(), String> {
	let mut request = client("自建接口")?
		.get(format!("{base_url}/search?q=Skiff&format=json"));
	if let Some(key) = api_key { request = request.bearer_auth(key); }
	let response = request.send().await.map_err(|e| {
		if e.is_timeout() {
			format!("连接自建接口超时（{base_url}），请检查地址是否可访问")
		} else {
			format!("无法连接自建接口（{base_url}），请检查地址、端口与服务是否在运行")
		}
	})?;

	let status = response.status();
	if status.is_success() {
		// A proxy in front of an unconfigured SearXNG answers 200 with HTML.
		let body = response.text().await.unwrap_or_default();
		return match serde_json::from_str::<Value>(&body) {
			Ok(value) if value.get("results").is_some() => Ok(()),
			_ => Err(format!("自建接口返回的不是搜索 JSON（{base_url}/search?format=json）")),
		};
	}
	match status.as_u16() {
		// Stock SearXNG answers 403 until `search.formats` includes json.
		401 | 403 => Err("自建接口拒绝访问：SearXNG 需在 settings.yml 的 search.formats 里加上 json，或检查 API Key".into()),
		404 => Err(format!("自建接口没有 /search 端点（{base_url}）")),
		_ => Err(format!("自建接口验证请求失败（HTTP {status}）")),
	}
}

async fn validate_engine(config: &Value, provider: &str) -> Result<(), String> {
	let spec = engine_spec(provider).ok_or("不支持的搜索引擎")?;
	if !read_configured(config, provider) {
		return Err(if spec.url_addressed {
			format!("尚未配置{}接口地址", spec.label)
		} else {
			format!("尚未配置 {} API Key", spec.label)
		});
	}
	match provider {
		"exa" => validate_exa_key(&read_provider_key(config, provider).unwrap_or_default()).await,
		"deepseek" => validate_deepseek_key(&read_provider_key(config, provider).unwrap_or_default()).await,
		"custom" => {
			let base_url = read_base_url(config, provider).ok_or("尚未配置自建接口地址")?;
			validate_custom(&base_url, read_provider_key(config, provider).as_deref()).await
		}
		_ => validate_tavily_key(&read_provider_key(config, provider).unwrap_or_default()).await,
	}
}

fn validation_success(provider: &str) -> String {
	if provider == "custom" { "自建接口连接正常".into() } else { format!("{} API Key 验证通过", engine_label(provider)) }
}

/// The `/web on|off` switch; a missing state file means off, so a new install
/// has to be switched on explicitly before the tool is exposed.
fn read_enabled_flag(state: &Value) -> bool {
	state.get("enabled").and_then(Value::as_bool).unwrap_or(false)
}

fn build_status(config: &Value) -> WebSearchStatus {
	let provider = read_provider(config);
	let agent_dir = super::get_pi_agent_dir();
	let engines = ENGINES
		.into_iter()
		.map(|engine| WebSearchEngine {
			provider: engine.to_string(),
			configured: read_configured(config, engine),
			key_hint: key_hint(read_provider_key(config, engine).as_ref()),
			base_url: read_base_url(config, engine),
		})
		.collect();
	let configured_providers = ENGINES.into_iter().filter(|engine| read_configured(config, *engine)).map(str::to_string).collect();
	let extension_installed = agent_dir
		.as_ref()
		.map(|dir| fs::read_to_string(dir.join("extensions").join(EXTENSION_NAME)).map(|text| text == EXTENSION_SOURCE).unwrap_or(false))
		.unwrap_or(false);
	let enabled = agent_dir
		.as_deref()
		.map(|dir| read_enabled_flag(&read_json(&dir.join(STATE_FILE))))
		.unwrap_or(true);

	WebSearchStatus {
		agent_dir: agent_dir.map(|p| p.to_string_lossy().to_string()),
		provider: provider.to_string(),
		configured: read_configured(config, provider),
		key_hint: key_hint(read_provider_key(config, provider).as_ref()),
		base_url: read_base_url(config, provider),
		extension_installed,
		enabled,
		configured_providers,
		engines,
	}
}

fn read_config() -> Result<Value, String> {
	let dir = super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录")?;
	Ok(read_json(&dir.join(KEY_FILE)))
}

fn read_web_search_status() -> WebSearchStatus {
	build_status(&read_config().unwrap_or_else(|_| json!({})))
}

#[tauri::command]
pub fn get_web_search_status() -> std::result::Result<WebSearchStatus, crate::product_error::ProductError> {
	let result: Result<WebSearchStatus, String> = (|| {
	Ok(read_web_search_status())

		})();
	result.map_err(crate::product_error::ProductError::from)
}

/// Validate one engine's saved credential without returning it to the frontend.
/// Defaults to the selected engine; naming another one lets the settings list
/// test a row the user has not switched to yet.
#[tauri::command]
pub async fn validate_web_search(provider: Option<String>) -> std::result::Result<WebSearchValidation, crate::product_error::ProductError> {
	let result: Result<WebSearchValidation, String> = async {
	let config = read_config()?;
	let provider = match provider.as_deref() {
		Some(value) => parse_provider(Some(value)).ok_or("不支持的搜索引擎")?,
		None => read_provider(&config),
	};
	Ok(match validate_engine(&config, provider).await {
		Ok(()) => WebSearchValidation { provider: provider.to_string(), ok: true, message: validation_success(provider) },
		Err(message) => WebSearchValidation { provider: provider.to_string(), ok: false, message },
	})

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// Stores one engine's credential under its own fields and makes that engine the
/// active one — the way joining a network both saves the password and connects.
/// Each engine keeps its own credential, so switching back never asks again.
#[tauri::command]
pub fn save_web_search_key(provider: String, api_key: Option<String>, base_url: Option<String>) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	let Some(provider) = parse_provider(Some(&provider)) else {
		return Err("不支持的搜索引擎".into());
	};
	let spec = engine_spec(provider).ok_or("不支持的搜索引擎")?;
	let key = api_key.map(|value| value.trim().to_string());
	if let Some(value) = key.as_deref() {
		if !value.is_empty() && (value.contains(['\r', '\n']) || value.starts_with(['!', '$'])) {
			return Err("API Key 必须是直接填写的密钥，不能是命令或变量表达式".into());
		}
	}
	let mut config = read_config()?;
	if spec.url_addressed {
		// The address is the credential that matters; the key stays optional so a
		// local SearXNG without authentication can be saved as-is. `None` keeps
		// whatever is stored, which is what editing only the address expects.
		let base = normalize_base_url(base_url.as_deref().unwrap_or_default())?;
		config["customBaseUrl"] = json!(base);
		if let Some(value) = key.as_deref() {
			config[spec.key_field] = if value.is_empty() { Value::Null } else { json!(value) };
		}
	} else {
		let value = key.as_deref().filter(|value| !value.is_empty()).ok_or_else(|| format!("请填写 {} API Key", spec.label))?;
		config[spec.key_field] = json!(value);
	}
	config["provider"] = json!(provider);
	let dir = super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录")?;
	write_json(&dir.join(KEY_FILE), &config)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

/// Switches the active engine without touching any engine's stored credential.
#[tauri::command]
pub fn set_web_search_provider(provider: String) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	let Some(provider) = parse_provider(Some(&provider)) else {
		return Err("不支持的搜索引擎".into());
	};
	let mut config = read_config()?;
	if !read_configured(&config, provider) {
		return Err(format!("{} 尚未配置，无法切换", engine_label(provider)));
	}
	config["provider"] = json!(provider);
	let dir = super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录")?;
	write_json(&dir.join(KEY_FILE), &config)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

/// Clears one engine's credential; the selection is kept, so the row falls back
/// to "需要配置" instead of disappearing. Defaults to the active engine.
#[tauri::command]
pub fn clear_web_search_key(provider: Option<String>) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	let mut config = read_config()?;
	let provider = match provider.as_deref() {
		Some(value) => parse_provider(Some(value)).ok_or("不支持的搜索引擎")?,
		None => read_provider(&config),
	};
	let spec = engine_spec(provider).ok_or("不支持的搜索引擎")?;
	config[spec.key_field] = Value::Null;
	if provider == "tavily" { config["apiKey"] = Value::Null; }
	if spec.url_addressed { config["customBaseUrl"] = Value::Null; }
	let dir = super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录")?;
	write_json(&dir.join(KEY_FILE), &config)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

/// Writes the bundled extension when it is missing or stale. Returns true when
/// the file actually changed, which means a running pi session needs a restart.
fn write_extension(dir: &Path) -> Result<bool, String> {
	let path = dir.join("extensions").join(EXTENSION_NAME);
	if let Some(parent) = path.parent() { fs::create_dir_all(parent).map_err(|e| format!("无法创建扩展目录 {}：{e}", parent.display()))?; }
	if fs::read_to_string(&path).map(|text| text == EXTENSION_SOURCE).unwrap_or(false) { return Ok(false); }
	fs::write(&path, EXTENSION_SOURCE).map_err(|e| format!("写入扩展文件失败 {}：{e}", path.display()))?;
	Ok(true)
}

/// Installs the lookup extension before pi starts, so a new install needs no
/// manual "install extension" step. Failures are non-fatal: a session without
/// the tool still works, and the settings button remains as a manual repair.
pub(crate) fn ensure_extension() -> Result<bool, String> {
	let dir = super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录")?;
	write_extension(&dir)
}

#[tauri::command]
pub fn install_web_search_extension() -> std::result::Result<bool, crate::product_error::ProductError> {
	let result: Result<bool, String> = (|| {
	ensure_extension()

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn provider_defaults_to_tavily_for_missing_or_unknown() {
		assert_eq!(read_provider(&json!({})), "tavily");
		assert_eq!(read_provider(&json!({ "provider": "bing" })), "tavily");
		assert_eq!(read_provider(&json!({ "provider": " exa " })), "exa");
		assert_eq!(read_provider(&json!({ "provider": "deepseek" })), "deepseek");
		assert_eq!(read_provider(&json!({ "provider": "custom" })), "custom");
		// `searxng` was never a provider name, but a stored file may say so.
		assert_eq!(read_provider(&json!({ "provider": "searxng" })), "tavily");
	}

	#[test]
	fn legacy_api_key_counts_as_tavily_only() {
		let config = json!({ "apiKey": "tvly-legacy" });
		assert_eq!(read_provider_key(&config, "tavily").as_deref(), Some("tvly-legacy"));
		assert_eq!(read_provider_key(&config, "exa"), None);
		assert_eq!(read_provider_key(&config, "deepseek"), None);
	}

	#[test]
	fn engine_keys_stay_separate() {
		let config = json!({
			"provider": "exa", "tavilyApiKey": "tvly-1", "exaApiKey": "exa-2",
			"deepseekApiKey": "sk-3", "customApiKey": "local-4",
		});
		assert_eq!(read_provider_key(&config, "tavily").as_deref(), Some("tvly-1"));
		assert_eq!(read_provider_key(&config, "exa").as_deref(), Some("exa-2"));
		assert_eq!(read_provider_key(&config, "deepseek").as_deref(), Some("sk-3"));
		assert_eq!(read_provider_key(&config, "custom").as_deref(), Some("local-4"));
		assert_eq!(read_provider(&config), "exa");
	}

	#[test]
	fn blank_keys_are_not_configured() {
		assert_eq!(read_provider_key(&json!({ "tavilyApiKey": "   " }), "tavily"), None);
		assert_eq!(read_provider_key(&json!({ "exaApiKey": "" }), "exa"), None);
		assert_eq!(read_provider_key(&json!({ "apiKey": "  " }), "tavily"), None);
		assert_eq!(read_provider_key(&json!({ "deepseekApiKey": " " }), "deepseek"), None);
	}

	#[test]
	fn the_self_built_engine_is_configured_by_its_address() {
		// A local SearXNG usually has no key, so the address alone must count.
		let with_url = json!({ "customBaseUrl": "http://127.0.0.1:8080" });
		assert!(read_configured(&with_url, "custom"));
		assert_eq!(read_provider_key(&with_url, "custom"), None);
		// A key without an address is not enough: there is nowhere to send it.
		assert!(!read_configured(&json!({ "customApiKey": "k" }), "custom"));
		assert!(!read_configured(&json!({ "customBaseUrl": "  " }), "custom"));
		// Hosted engines still need their key.
		assert!(!read_configured(&json!({ "deepseekApiKey": "" }), "deepseek"));
	}

	#[test]
	fn base_url_normalization_keeps_only_the_base() {
		assert_eq!(normalize_base_url("http://127.0.0.1:8080").as_deref(), Ok("http://127.0.0.1:8080"));
		assert_eq!(normalize_base_url(" http://127.0.0.1:8080/ ").as_deref(), Ok("http://127.0.0.1:8080"));
		assert_eq!(normalize_base_url("https://search.example.com/search").as_deref(), Ok("https://search.example.com"));
		assert_eq!(normalize_base_url("https://search.example.com/search/").as_deref(), Ok("https://search.example.com"));
		assert_eq!(normalize_base_url("https://search.example.com/searxng/").as_deref(), Ok("https://search.example.com/searxng"));
	}

	#[test]
	fn base_url_normalization_rejects_unusable_addresses() {
		assert!(normalize_base_url("").is_err());
		assert!(normalize_base_url("   ").is_err());
		assert!(normalize_base_url("127.0.0.1:8080").is_err());
		assert!(normalize_base_url("ftp://example.com").is_err());
		assert!(normalize_base_url("http://user:pass@example.com").is_err());
		assert!(normalize_base_url("http://exa mple.com").is_err());
		assert!(normalize_base_url("http://").is_err());
	}

	#[test]
	fn a_new_install_starts_with_web_search_off() {
		assert!(!read_enabled_flag(&json!({})));
		assert!(read_enabled_flag(&json!({ "enabled": true })));
		assert!(!read_enabled_flag(&json!({ "enabled": false })));
		assert!(!read_enabled_flag(&json!({ "enabled": "true" })));
	}

	#[test]
	fn provider_parse_is_strict_for_writes() {
		assert_eq!(parse_provider(Some("tavily")), Some("tavily"));
		assert_eq!(parse_provider(Some(" exa ")), Some("exa"));
		assert_eq!(parse_provider(Some("deepseek")), Some("deepseek"));
		assert_eq!(parse_provider(Some("custom")), Some("custom"));
		assert_eq!(parse_provider(Some("bing")), None);
		assert_eq!(parse_provider(Some("SearXNG")), None);
		assert_eq!(parse_provider(None), None);
	}

	#[test]
	fn status_lists_every_engine_in_display_order() {
		let status = build_status(&json!({ "provider": "deepseek", "deepseekApiKey": "sk-1", "customBaseUrl": "http://127.0.0.1:8080" }));
		let rows: Vec<(&str, bool)> = status.engines.iter().map(|engine| (engine.provider.as_str(), engine.configured)).collect();
		assert_eq!(rows, [("tavily", false), ("exa", false), ("deepseek", true), ("custom", true)]);
		assert_eq!(status.configured_providers, ["deepseek", "custom"]);
		assert_eq!(status.provider, "deepseek");
		assert!(status.configured);
		assert_eq!(status.key_hint.as_deref(), Some("…sk-1"));
		assert_eq!(status.base_url, None, "hosted engines have no address");
	}

	#[test]
	fn key_hint_shows_only_the_tail() {
		assert_eq!(key_hint(Some(&"tvly-abcdef6d93".to_string())).as_deref(), Some("…6d93"));
		assert_eq!(key_hint(None), None);
	}
}
