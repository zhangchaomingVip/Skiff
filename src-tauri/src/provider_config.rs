//! Provider-owned models. Relays and their models are the whole configuration;
//! the retired family layer survives only as migration input (see `legacy`).

pub(crate) mod provider_models;
pub use provider_models::ProviderModel;

use std::collections::HashMap;
use std::future::Future;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::task::Poll;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::crypto;
use super::providers;

/// Provider projection prefix; keys look like `skiff-relay-<relay>`.
const KEY_PREFIX: &str = "skiff-relay-";
/// Anything under this prefix is managed by Skiff and may be garbage-collected.
const MANAGED_PREFIX: &str = "skiff-";

/// pi's thinking levels in ascending order. `off` is implicit: it is always
/// selectable, and the levels after it are the ones a model may support.
const THINKING_LEVELS: [&str; 6] = ["minimal", "low", "medium", "high", "xhigh", "max"];

/// Relay protocols in display order: stored id plus the pi API that speaks it.
const PROTOCOLS: [(&str, &str); 6] = [
	("kimi", "openai-completions"),
	("openai", "openai-completions"),
	("openai-responses", "openai-responses"),
	("anthropic", "anthropic-messages"),
	("google-genai", "google-generative-ai"),
	("vertex", "google-vertex"),
];

/// Unknown, absent or mixed-case values fall back to the legacy default.
pub(crate) fn normalize_protocol(raw: Option<&str>) -> String {
	let candidate = raw.unwrap_or("").trim().to_ascii_lowercase();
	PROTOCOLS.iter().find(|(id, _)| *id == candidate).map(|(id, _)| (*id).to_string()).unwrap_or_else(|| "openai".into())
}

/// The pi API name a relay's protocol speaks.
pub fn protocol_api(relay: &RelaySpec) -> &'static str {
	let protocol = normalize_protocol(relay.protocol.as_deref());
	PROTOCOLS.iter().find(|(id, _)| *id == protocol).map(|(_, api)| *api).unwrap_or("openai-completions")
}

/// Anthropic's SDK appends `/v1` itself, so a relay typed as
/// `https://api.anthropic.com/v1` must lose that suffix before use.
pub(crate) fn anthropic_root(base: &str) -> String {
	let trimmed = base.trim_end_matches('/');
	match trimmed.strip_suffix("/v1") {
		Some(root) if !root.is_empty() => root.to_string(),
		_ => trimmed.to_string(),
	}
}

/// The messages endpoint the SDK will actually call for a stored base URL.
fn anthropic_messages_url(base: &str) -> String {
	format!("{}/v1/messages", anthropic_root(base))
}

/// The base URL pi should use for a relay, which differs per adapter.
pub(crate) fn runtime_base_url(relay: &RelaySpec) -> String {
	if protocol_api(relay) == "anthropic-messages" { anthropic_root(&relay.base_url) } else { relay.base_url.clone() }
}

/// pi only lists `xhigh` and `max` when `thinkingLevelMap` declares them, and
/// otherwise offers every remaining level unconditionally. Projecting real
/// capabilities therefore means writing the map explicitly.
fn thinking_level_map(levels: &[String]) -> Value {
	let mut map = serde_json::Map::new();
	for level in THINKING_LEVELS.iter() {
		// A level the model lacks is declared `null`, which is how pi hides it;
		// omission would leave it enabled.
		let available = levels.iter().any(|declared| declared == level);
		map.insert((*level).to_string(), if available { Value::String((*level).to_string()) } else { Value::Null });
	}
	Value::Object(map)
}

/// Accepts every level a model is declared to support, dropping `off` (which
/// is implicit) and returning the levels in pi's order.
fn normalize_thinking_levels(levels: Option<&[String]>) -> Result<Vec<String>, String> {
	let mut accepted = std::collections::HashSet::new();
	for level in levels.unwrap_or_default() {
		let level = level.trim().to_ascii_lowercase();
		if level == "off" || level.is_empty() { continue; }
		if !THINKING_LEVELS.contains(&level.as_str()) {
			return Err(format!("不支持的推理等级：{level}"));
		}
		accepted.insert(level);
	}
	Ok(THINKING_LEVELS.iter().filter(|level| accepted.contains(**level)).map(|level| (*level).to_string()).collect())
}

fn default_true() -> bool {
	true
}

fn default_timeout() -> u64 {
	300
}

fn default_schema_version() -> u64 {
	7
}

/// Fallback USD→CNY rate for the public catalog; user-adjustable, not fetched online.
fn default_usd_cny_rate() -> f64 {
	7.2
}

#[derive(Clone, Copy, Default, Serialize, Deserialize)]
pub enum Currency {
	#[default]
	#[serde(rename = "CNY")]
	Cny,
	#[serde(rename = "USD")]
	Usd,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelSpec {
	pub model_id: String,
	/// Per-model image capability; old configurations retain the route default.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub vision: Option<bool>,
	/// Thinking levels this model supports; absent inherits the route default.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub thinking_levels: Option<Vec<String>>,
	#[serde(default)]
	pub alias: String,
	#[serde(default)]
	pub input_cost: f64,
	#[serde(default)]
	pub output_cost: f64,
	#[serde(default)]
	pub cache_read_cost: f64,
	#[serde(default)]
	pub cache_write_cost: f64,
	#[serde(default)]
	pub currency: Currency,
	#[serde(default)]
	pub max_tokens: u64,
	pub context_window: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelaySpec {
	pub id: String,
	/// Unique across relays; shown in settings and the picker.
	pub name: String,
	pub base_url: String,
	/// Plain text in memory and on the IPC boundary; sealed on disk.
	#[serde(default)]
	pub api_key: String,
	/// Wire protocol: `openai` (default), `kimi`, `openai-responses`,
	/// `anthropic`, `google-genai` or `vertex`. Absent means the legacy
	/// OpenAI-compatible behaviour.
	#[serde(default)]
	pub protocol: Option<String>,
	#[serde(default = "default_timeout")]
	pub timeout_seconds: u64,
	#[serde(default = "default_true")]
	pub enabled: bool,
	#[serde(default)]
	pub billing_account_id: String,
	/// Applied to official model prices for runtime billing; absent preserves legacy prices.
	#[serde(default, skip_serializing_if = "Option::is_none")]
	pub price_multiplier: Option<f64>,
	#[serde(default)]
	pub excluded_model_ids: Vec<String>,
	/// Legacy v3–v5 input: models discovered before they belonged to a route.
	/// Migration folds them into `models`; new saves always leave it empty.
	#[serde(default, skip_serializing_if = "Vec::is_empty")]
	pub unassigned_models: Vec<ModelSpec>,
	#[serde(default)]
	pub models: Vec<ProviderModel>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProvidersConfig {
	#[serde(default = "default_schema_version")]
	pub version: u64,
	#[serde(default)]
	pub relays: Vec<RelaySpec>,
	/// USD→CNY conversion applied when prefilling official catalog prices.
	#[serde(default = "default_usd_cny_rate")]
	pub usd_cny_rate: f64,
}

impl Default for ProvidersConfig {
	fn default() -> Self {
		ProvidersConfig {
			version: default_schema_version(),
			relays: Vec::new(),
			usd_cny_rate: default_usd_cny_rate(),
		}
	}
}

/// One selectable (relay, model) entry, resolved for the picker and router.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeOffer {
	pub offer_id: String,
	pub relay_id: String,
	pub relay_name: String,
	pub provider_key: String,
	pub model_id: String,
	pub alias: String,
	pub billing_account_id: String,
	#[serde(skip_serializing_if = "Option::is_none")]
	pub price_multiplier: Option<f64>,

	pub legacy_route_ids: Vec<String>,
	pub legacy_provider_keys: Vec<String>,
	pub streaming: bool,
	pub tools: bool,
	pub vision: bool,
	pub reasoning: bool,
	/// Resolved thinking levels, `off` included: what the picker will offer.
	pub thinking_levels: Vec<String>,
	pub input_cost: f64,
	pub output_cost: f64,
	pub cache_read_cost: f64,
	pub cache_write_cost: f64,
	pub currency: Currency,
	pub max_tokens: u64,
	pub context_window: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestResult {
	pub ok: bool,
	pub latency_ms: u64,
	pub status: Option<u16>,
	pub error: Option<String>,
}

// --- storage -----------------------------------------------------------------

pub fn config_path(dir: &Path) -> std::path::PathBuf {
	dir.join("skiff-families.json")
}

fn route_id_seed(family_id: &str, relay_id: &str) -> String {
	format!("route-{}-{}", sanitize_component(family_id), sanitize_component(relay_id))
}

/// Adds route identity and pricing fields, and converts the legacy explicit
/// route choice into the new ordering rule before serde deserializes the file.
fn migrate_value_to_v5(value: &mut Value) {
	let Some(root) = value.as_object_mut() else { return };
	let mut families = root.get_mut("families").and_then(Value::as_array_mut);
	if let Some(families) = families.as_deref_mut() {
		for family in families {
			let Some(family_obj) = family.as_object_mut() else { continue };
			let family_id = family_obj.get("id").and_then(Value::as_str).unwrap_or("family").to_string();
			let preferred_route = family_obj.remove("defaultRouteId").filter(Value::is_string).or_else(|| family_obj.remove("defaultRelayId"));
			let routes = family_obj.get_mut("routes").and_then(Value::as_array_mut);
			if let Some(routes) = routes {
				for route in routes {
					let Some(route_obj) = route.as_object_mut() else { continue };
					let relay_id = route_obj.get("relayId").and_then(Value::as_str).unwrap_or("relay").to_string();
					let route_id = route_obj.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()).map(str::to_string)
						.unwrap_or_else(|| route_id_seed(&family_id, &relay_id));
					route_obj.insert("id".into(), Value::String(route_id.clone()));
					route_obj.entry("enabled").or_insert_with(|| Value::Bool(true));
					if let Some(models) = route_obj.get_mut("models").and_then(Value::as_array_mut) {
						for model in models {
							let Some(model_obj) = model.as_object_mut() else { continue };
							model_obj.entry("alias").or_insert_with(|| Value::String(String::new()));
							let input = model_obj.get("inputCost").cloned().unwrap_or_else(|| Value::from(0));
							model_obj.entry("cacheReadCost").or_insert_with(|| input.clone());
							model_obj.entry("cacheWriteCost").or_insert(input);
						}
					}
				}
			}
			if let (Some(preferred), Some(routes)) = (preferred_route.as_ref().and_then(Value::as_str), family_obj.get_mut("routes").and_then(Value::as_array_mut)) {
				if let Some(index) = routes.iter().position(|route| route.get("id").and_then(Value::as_str) == Some(preferred) || route.get("relayId").and_then(Value::as_str) == Some(preferred)) {
					routes.swap(0, index);
				}
			}
		}
	}
	if let Some(relays) = root.get_mut("relays").and_then(Value::as_array_mut) {
		for relay in relays {
			if let Some(object) = relay.as_object_mut() {
				object.entry("billingAccountId").or_insert_with(|| Value::String(String::new()));
			}
		}
	}
	root.insert("version".into(), Value::from(5));
}

/// Raw view: keys still carry their on-disk ciphertext.
pub fn load(dir: &Path) -> Result<ProvidersConfig, String> {
	let path = config_path(dir);
	if !path.exists() {
		return Ok(Default::default());
	}
	let bytes = std::fs::read(&path).map_err(|_| "无法读取供应商配置".to_string())?;
	let mut value: Value = serde_json::from_slice(&bytes)
		.map_err(|_| "供应商配置不是有效 JSON，请修复或删除 skiff-families.json".to_string())?;
	let old_version = value["version"].as_u64().unwrap_or(1);
	if old_version < 3 { return Err("此配置早于当前配置版本，请先升级旧版配置；原文件已保留".into()); }
	if old_version > 7 { return Err("配置版本高于当前支持版本，原文件已保留".into()); }
	if old_version < 5 { migrate_value_to_v5(&mut value); }
	// v3–v6 files still describe models through family routes. Convert them
	// once, keep the source bytes, then read the rewritten file so the returned
	// value always matches what is on disk.
	if old_version < 7 {
		let config = legacy::read(&value)?;
		validate_config(&config)?;
		keep_backup(dir, &bytes)?;
		save(dir, &config)?;
	}
	let value: Value = serde_json::from_slice(&std::fs::read(&path).map_err(|_| "无法读取供应商配置".to_string())?)
		.map_err(|_| "供应商配置不是有效 JSON，请修复或删除 skiff-families.json".to_string())?;
	let mut config: ProvidersConfig = serde_json::from_value(value)
		.map_err(|_| "供应商配置不是有效 JSON，请修复或删除 skiff-families.json".to_string())?;
	// Hand edits may store an output ceiling equal to the whole window; clamp on
	// read so projections, offers and the settings UI agree.
	for relay in &mut config.relays {
		relay.unassigned_models.clear();
		for entry in &mut relay.models {
			entry.model.max_tokens = usable_max_tokens(entry.model.max_tokens, entry.model.context_window);
		}
	}
	validate_config(&config)?;
	Ok(config)
}

/// Keeps the pre-migration bytes for one round trip; a different older backup
/// keeps its content and gets a numbered sibling instead.
fn keep_backup(dir: &Path, bytes: &[u8]) -> Result<(), String> {
	let mut backup = dir.join("skiff-families.pre-v7.bak.json");
	if backup.exists() && std::fs::read(&backup).map_err(|_| "无法读取原配置备份")? != bytes {
		backup = dir.join(format!("skiff-families.pre-v7.{}.bak.json", next_id()));
	}
	if !backup.exists() {
		use std::io::Write;
		let mut file = std::fs::OpenOptions::new().write(true).create_new(true).open(&backup).map_err(|_| "无法备份原配置")?;
		file.write_all(bytes).and_then(|_| file.sync_all()).map_err(|_| "无法备份原配置")?;
	}
	Ok(())
}

/// Shapes of v3–v6 files. Read only: nothing here is written back, so the
/// retired family layer never returns to a configuration.
mod legacy {
	use super::*;

	#[derive(Deserialize)]
	#[serde(rename_all = "camelCase")]
	pub struct ModelFamily {
		pub id: String,
		#[serde(default)]
		pub routes: Vec<RouteSpec>,
	}

	#[derive(Deserialize)]
	#[serde(rename_all = "camelCase")]
	pub struct RouteSpec {
		#[serde(default)]
		pub id: String,
		pub relay_id: String,
		#[serde(default = "default_true")]
		pub enabled: bool,
		#[serde(default)]
		pub models: Vec<ModelSpec>,
		#[serde(default = "default_true")]
		pub streaming: bool,
		#[serde(default)]
		pub tools: bool,
		#[serde(default)]
		pub vision: bool,
		#[serde(default)]
		pub reasoning: bool,
		#[serde(default)]
		pub thinking_levels: Vec<String>,
	}

	#[derive(Deserialize)]
	#[serde(rename_all = "camelCase")]
	struct Config {
		relays: Vec<RelaySpec>,
		#[serde(default)]
		families: Vec<ModelFamily>,
		#[serde(default = "default_usd_cny_rate")]
		usd_cny_rate: f64,
	}

	/// v6 files already keep their models on the relay; older ones carry them on
	/// family routes, which `provider_models::migrate` folds into the relay.
	pub fn read(value: &Value) -> Result<ProvidersConfig, String> {
		let legacy: Config = serde_json::from_value(value.clone())
			.map_err(|_| "供应商配置不是有效 JSON，请修复或删除 skiff-families.json".to_string())?;
		let mut relays = legacy.relays;
		if value["version"].as_u64().unwrap_or(6) < 6 {
			provider_models::migrate(&legacy.families, &mut relays)?;
		}
		for relay in &mut relays {
			relay.unassigned_models.clear();
			for entry in &mut relay.models {
				entry.model.max_tokens = usable_max_tokens(entry.model.max_tokens, entry.model.context_window);
			}
		}
		Ok(ProvidersConfig { version: default_schema_version(), relays, usd_cny_rate: legacy.usd_cny_rate })
	}
}

/// Plaintext view for IPC and for anything that will be re-saved.
pub fn load_plain(dir: &Path) -> Result<ProvidersConfig, String> {
	let mut config = load(dir)?;
	unsealed(&mut config)?;
	Ok(config)
}

fn unsealed(config: &mut ProvidersConfig) -> Result<(), String> {
	for relay in &mut config.relays {
		if relay.api_key.is_empty() {
			continue;
		}
		relay.api_key = crypto::open(&relay.api_key)
			.map_err(|_| format!("无法解密 {} 的密钥，请在原设备恢复配置", relay.name))?;
	}
	Ok(())
}

/// Persists the config (sealing keys) and mirrors it into pi's configuration.
pub fn save(dir: &Path, config: &ProvidersConfig) -> Result<(), String> {
	let mut stored = config.clone();
	for relay in &mut stored.relays {
		if relay.api_key.is_empty() || crypto::is_sealed(&relay.api_key) {
			continue;
		}
		if let Some(sealed) = crypto::seal(&relay.api_key)? {
			relay.api_key = sealed;
		}
	}
	std::fs::create_dir_all(dir).map_err(|_| "无法创建配置目录".to_string())?;
	let encoded = serde_json::to_value(&stored).map_err(|_| "无法编码供应商配置")?;
	let paths = [dir.join("models.json"), dir.join("auth.json"), config_path(dir)];
	let backups = paths.iter().map(|path| {
		if path.exists() { std::fs::read(path).map(Some).map_err(|_| "无法备份配置".to_string()) } else { Ok(None) }
	}).collect::<Result<Vec<_>, _>>()?;
	let result = project(dir, config).and_then(|_| providers::atomic_write(&config_path(dir), &encoded));
	if let Err(error) = result {
		let mut failed = false;
		for (path, backup) in paths.iter().zip(backups) {
			if std::fs::read(path).ok().as_ref() == backup.as_ref() { continue; }
			let restored = match backup {
				Some(bytes) => std::fs::write(path, bytes),
				None if path.exists() => std::fs::remove_file(path),
				None => Ok(()),
			};
			failed |= restored.is_err();
		}
		return Err(if failed { format!("{error}；配置恢复失败，请检查配置目录") } else { error });
	}
	Ok(())
}

// --- validation --------------------------------------------------------------

fn validate_base_url(raw: &str) -> Result<String, String> {
	let url = reqwest::Url::parse(raw.trim()).map_err(|_| "Base URL 必须以 http:// 或 https:// 开头".to_string())?;
	if !["http", "https"].contains(&url.scheme()) || url.host_str().is_none() {
		return Err("Base URL 必须以 http:// 或 https:// 开头".into());
	}
	if !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
		return Err("Base URL 不能包含凭据、查询参数或片段".into());
	}
	Ok(url.as_str().trim_end_matches('/').to_string())
}

fn validate_model_id(raw: &str) -> Result<String, String> {
	let trimmed = raw.trim();
	if trimmed.is_empty() {
		return Err("模型 ID 不能为空".into());
	}
	if trimmed.len() > 256 || trimmed.chars().any(char::is_control) {
		return Err("模型 ID 无效".into());
	}
	Ok(trimmed.to_string())
}

fn validate_alias(raw: &str) -> Result<String, String> {
	let trimmed = raw.trim();
	if trimmed.chars().count() > 64 || trimmed.chars().any(char::is_control) {
		return Err("模型别名不能超过 64 个字符或包含控制字符".into());
	}
	Ok(trimmed.to_string())
}

fn display_name(raw: &str) -> Result<String, String> {
	let trimmed = raw.trim();
	let length = trimmed.chars().count();
	if length == 0 || length > 32 {
		return Err("显示名需为 1–32 个字符".into());
	}
	if trimmed.chars().any(char::is_control) {
		return Err("显示名不能包含控制字符".into());
	}
	Ok(trimmed.to_string())
}

fn validate_api_key(raw: &str) -> Result<String, String> {
	let trimmed = raw.trim();
	if trimmed.contains(['\r', '\n']) || trimmed.starts_with(['!', '$']) {
		return Err("API Key 必须是直接填写的密钥，不能是命令或变量表达式".into());
	}
	Ok(trimmed.to_string())
}

fn money(value: f64) -> f64 {
	if value.is_finite() && value >= 0.0 { (value * 1_000_000.0).round() / 1_000_000.0 } else { 0.0 }
}

fn next_id() -> String {
	let nanos = std::time::SystemTime::now()
		.duration_since(std::time::UNIX_EPOCH)
		.map(|value| value.as_nanos())
		.unwrap_or_default();
	format!("r{nanos}")
}

fn sanitize_component(id: &str) -> String {
	let mut out: String = id.chars().filter(|character| character.is_ascii_alphanumeric() || *character == '-' || *character == '_').collect();
	if out.is_empty() {
		out.push('r');
	}
	out.truncate(48);
	out
}

/// Validates one relay, resolving the name against the other relays.
fn normalize_relay(mut relay: RelaySpec, config: &ProvidersConfig) -> Result<RelaySpec, String> {
	let name = display_name(&relay.name)?;
	if config.relays.iter().any(|other| other.id != relay.id && other.name.eq_ignore_ascii_case(&name)) {
		return Err("中转名称不能重复".into());
	}
	let mut id: String = relay.id.chars().filter(|character| character.is_ascii_alphanumeric() || *character == '-' || *character == '_').collect();
	if id.is_empty() {
		id = next_id();
	}
	id.truncate(48);
	relay.id = id;
	relay.name = name;
	relay.base_url = validate_base_url(&relay.base_url)?;
	relay.api_key = validate_api_key(&relay.api_key)?;
	if relay.price_multiplier.is_some_and(|value| !value.is_finite() || value < 0.0) {
		return Err("价格倍率必须为非负数".into());
	}
	relay.timeout_seconds = relay.timeout_seconds.clamp(5, 600);
	relay.excluded_model_ids = relay.excluded_model_ids.iter().map(|id| validate_model_id(id)).collect::<Result<Vec<_>, _>>()?;
	relay.excluded_model_ids.sort();
	relay.excluded_model_ids.dedup();
	relay.unassigned_models = normalize_models(&relay.unassigned_models)?;
	let normalized = normalize_models(&relay.models.iter().map(|entry| entry.model.clone()).collect::<Vec<_>>())?;
	for (entry, model) in relay.models.iter_mut().zip(normalized) {
		entry.model = model;
	}
	relay.protocol = Some(normalize_protocol(relay.protocol.as_deref()));
	Ok(relay)
}

/// Conservative default budget for a stored output "limit" that is not one.
/// models.dev (mirroring provider pages) lists an output ceiling equal to the
/// whole context window for Kimi models — K3 advertises a 1M maximum
/// `max_completion_tokens`. Spending that as the per-request budget asks pi to
/// reserve nearly the whole window for completion, and the relay rejects the
/// request the moment its own input count exceeds pi's estimate by more than
/// pi's 4096-token margin (a small miss for CJK prompts).
pub(crate) const FALLBACK_MAX_OUTPUT: u64 = 32768;

/// The default output budget handed to pi. Values below the window are a
/// deliberate choice and kept; anything at or beyond it is a ceiling, not a
/// budget, and falls back to a conservative cap that leaves room for input.
pub(crate) fn usable_max_tokens(max_tokens: u64, context_window: u64) -> u64 {
	if context_window == 0 || max_tokens < context_window {
		return max_tokens;
	}
	(context_window / 2).min(FALLBACK_MAX_OUTPUT).max(1)
}

/// Validates a provider's models and their uniqueness within the provider.
fn normalize_models(models: &[ModelSpec]) -> Result<Vec<ModelSpec>, String> {
	let mut normalized = Vec::with_capacity(models.len());
	let mut ids = std::collections::HashSet::new();
	for model in models {
		let model_id = validate_model_id(&model.model_id)?;
		if !ids.insert(model_id.clone()) {
			return Err("同一供应商内模型 ID 不能重复".into());
		}
		if model.context_window == 0 || model.max_tokens == 0 || model.max_tokens > model.context_window {
			return Err("上下文窗口和默认最大输出必须为正整数，且最大输出不能超过上下文窗口".into());
		}
		let alias = validate_alias(&model.alias)?;
		let thinking_levels = model.thinking_levels.as_deref().map(|levels| normalize_thinking_levels(Some(levels))).transpose()?;
		let input_cost = money(model.input_cost);
		let cache_read_cost = money(model.cache_read_cost);
		let cache_write_cost = money(model.cache_write_cost);
		normalized.push(ModelSpec {
			model_id,
			vision: model.vision,
			thinking_levels,
			alias,
			input_cost,
			output_cost: money(model.output_cost),
			cache_read_cost,
			cache_write_cost,
			currency: model.currency,
			max_tokens: usable_max_tokens(model.max_tokens, model.context_window),
			context_window: model.context_window,
			});
			}
			Ok(normalized)
}

fn validate_config(config: &ProvidersConfig) -> Result<(), String> {
	let mut ids = std::collections::HashSet::new();
	for relay in &config.relays {
		if relay.id.is_empty() || !ids.insert(provider_models::key(&relay.id)) { return Err("供应商 ID 重复或无效，原配置已保留".into()); }
		if relay.price_multiplier.is_some_and(|value| !value.is_finite() || value < 0.0) {
			return Err("价格倍率必须为非负数".into());
		}
		// Model IDs must stay unique per provider: the projected (provider, model)
		// pair is what pi addresses.
		normalize_models(&relay.models.iter().map(|entry| entry.model.clone()).collect::<Vec<_>>())?;
		let multiplier = relay.price_multiplier.unwrap_or(1.0);
		if relay.models.iter().map(|entry| &entry.model).any(|model| [model.input_cost, model.output_cost, model.cache_read_cost, model.cache_write_cost].iter().any(|cost| !(cost * multiplier).is_finite())) {
			return Err("模型单价与价格倍率的乘积超出范围".into());
		}
	}
	Ok(())
}

fn key_env(key: &str) -> String {
	format!("SKIFF_KEY_{}", key.replace('-', "_"))
}

/// The levels a model advertises: its own declaration, else the route default.
fn is_managed_key(key: &str) -> bool {
	key.starts_with(MANAGED_PREFIX)
}

/// Secrets are decrypted only into the child environment, never auth.json.
/// The runtime extension implements each route's request capabilities.
pub fn prepare_runtime(dir: &Path, cmd: &mut std::process::Command) -> Result<(), String> {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	let config = load_plain(dir)?;
	// A pi agent can write files in its workspace, including models.json. Restore
	// Skiff-owned provider entries before pi reads its config so a model editing
	// that file cannot leave the next connection with stale or missing routes.
	// `project` preserves providers and fields that Skiff does not own.
	project(dir, &config)?;
	prepare_retry(dir)?;
	prepare_shell_prefix(dir)?;
	let mut routes = Vec::new();
	for relay in &config.relays {
		let models: Vec<_> = provider_models::enabled(&config, relay).map(|entry| provider_models::projection(entry, relay)).collect();
		if models.is_empty() { continue; }
		let key = provider_models::key(&relay.id);
		cmd.env(key_env(&key), &relay.api_key);
		routes.push(json!({"providerKey": key, "baseUrl": runtime_base_url(relay), "api": protocol_api(relay),
			"keyEnv": key_env(&key), "timeoutSeconds": relay.timeout_seconds, "models": models}));
	}
	eprintln!("[skiff] prepare_runtime: {} enabled provider(s) to project", routes.len());
	if routes.is_empty() {
		eprintln!("[skiff] prepare_runtime: no enabled relay; pi will start without managed providers");
		return Ok(());
	}
	let extension = dir.join("skiff-provider-runtime.js");
	let source = include_str!("pi_extensions/provider_runtime.js");
	if std::fs::read_to_string(&extension).ok().as_deref() != Some(source) {
		std::fs::write(&extension, source).map_err(|_| "无法安装供应商请求适配器")?;
	}
	let budget_extension = dir.join("payload-budget.js");
	let budget_source = include_str!("pi_extensions/payload-budget.js");
	if std::fs::read_to_string(&budget_extension).ok().as_deref() != Some(budget_source) {
		std::fs::write(&budget_extension, budget_source).map_err(|_| "无法安装请求体预算适配器")?;
	}
	let encoded = serde_json::to_string(&routes).map_err(|_| "无法编码供应商运行时配置")?;
	// Windows limits the complete child environment to roughly 32 KiB. A
	// workspace with many routes/models can exceed that when the whole runtime
	// projection is placed in one environment variable, leaving pi with no
	// registered managed providers and misleading "Model not found" errors.
	// Keep the JSON environment path for small configurations and use a local,
	// key-free file for larger projections.
	let runtime_file = dir.join("skiff-provider-runtime.json");
	std::fs::write(&runtime_file, &encoded).map_err(|_| "无法写入供应商运行时配置")?;
	eprintln!("[skiff] prepare_runtime: extension={} runtime_file={} encoded_bytes={}", extension.display(), runtime_file.display(), encoded.len());
	cmd.env("SKIFF_PROVIDER_RUNTIME_FILE", &runtime_file);
	if encoded.len() <= 24_000 { cmd.env("SKIFF_PROVIDER_RUNTIME", encoded); }
	else { cmd.env_remove("SKIFF_PROVIDER_RUNTIME"); }
	cmd.arg("--extension").arg(extension);
	Ok(())
}

/// Let pi own continuation, backoff and cancellation; never resend user prompts.
fn prepare_retry(dir: &Path) -> Result<(), String> {
	let path = dir.join("settings.json");
	let original = providers::read_config(&path)?;
	let mut settings = original.clone();
	if !settings["retry"].is_object() { settings["retry"] = json!({}); }
	settings["retry"]["enabled"] = json!(true);
	settings["retry"]["maxRetries"] = json!(5);
	if settings != original { providers::atomic_write(&path, &settings)?; }
	Ok(())
}

/// Windows native commands (`ping`, `ipconfig`, `systeminfo`) write their
/// console code page, which is GBK on a Chinese system. pi decodes child output
/// as UTF-8, so those bytes turn into U+FFFD replacement characters before
/// Skiff ever sees them. Switching the shell's console to UTF-8 first makes the
/// bytes match pi's decoder; Windows then falls back to English messages for
/// commands whose resources have no 65001 table.
#[cfg(windows)]
const SHELL_COMMAND_PREFIX: Option<&str> = Some("chcp.com 65001 >/dev/null 2>&1");
#[cfg(not(windows))]
const SHELL_COMMAND_PREFIX: Option<&str> = None;

/// A prefix the user set themselves wins: it may already switch code pages or
/// prepare the shell in a way that matters to their workflows.
fn prepare_shell_prefix(dir: &Path) -> Result<(), String> {
	let Some(prefix) = SHELL_COMMAND_PREFIX else { return Ok(()); };
	let path = dir.join("settings.json");
	let original = providers::read_config(&path)?;
	if original["shellCommandPrefix"].is_string() {
		return Ok(());
	}
	let mut settings = original.clone();
	settings["shellCommandPrefix"] = json!(prefix);
	providers::atomic_write(&path, &settings)?;
	Ok(())
}

/// Rewrites `models.json` and `auth.json` so pi can dispatch every enabled
/// route. Unknown providers and unknown fields are preserved verbatim; stale
/// `skiff-` keys (including v2 leftovers) are dropped.
pub fn project(dir: &Path, config: &ProvidersConfig) -> Result<(), String> {
	let models_path = dir.join("models.json");
	let auth_path = dir.join("auth.json");
	let models_existed = models_path.exists();
	let original = providers::read_config(&models_path)?;
	let mut models = original.clone();
	let mut auth = providers::read_config(&auth_path)?;
	if models.get("providers").is_none() {
		models["providers"] = json!({});
	}

	let desired: Vec<_> = config.relays.iter().filter(|relay| provider_models::enabled(config, relay).next().is_some()).collect();
	{
		let map = models["providers"].as_object_mut().ok_or("pi 配置的 providers 必须是对象")?;
		map.retain(|key, _| !is_managed_key(key));
		for relay in &desired {
			map.insert(provider_models::key(&relay.id), json!({"api": protocol_api(relay), "baseUrl": runtime_base_url(relay),
				"models": provider_models::enabled(config, relay).map(|entry| provider_models::projection(entry, relay)).collect::<Vec<_>>() }));
		}
	}
	if let Some(map) = auth.as_object_mut() {
		map.retain(|key, _| !is_managed_key(key));
		for relay in &desired {
			if !relay.api_key.is_empty() { let key = provider_models::key(&relay.id); map.insert(key.clone(), json!({"type": "api_key", "key": format!("${}", key_env(&key))})); }
		}
	}

	providers::atomic_write(&models_path, &models)?;
	if let Err(error) = providers::atomic_write(&auth_path, &auth) {
		let rollback = if models_existed {
			providers::atomic_write(&models_path, &original)
		} else {
			std::fs::remove_file(&models_path).map_err(|_| "无法恢复模型配置".to_string())
		};
		if rollback.is_err() {
			return Err("凭据保存失败，且无法恢复模型配置，请检查 pi 配置文件".into());
		}
		return Err(error);
	}
	Ok(())
}

// --- runtime view ------------------------------------------------------------

pub fn runtime_offers(config: &ProvidersConfig) -> Vec<RuntimeOffer> {
	provider_models::offers(config)
}

// --- mutations ---------------------------------------------------------------

fn apply(dir: &Path, mutate: impl FnOnce(&mut ProvidersConfig) -> Result<(), String>) -> Result<ProvidersConfig, String> {
	let mut config = load_plain(dir)?;
	mutate(&mut config)?;
	validate_config(&config)?;
	save(dir, &config)?;
	crate::settings_metadata::reconcile(dir, &config);
	Ok(config)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelayBatchPreview {
	pub token: String,
	pub names: Vec<String>,
	pub model_count: usize,
}

pub fn relay_batch_preview(config: &ProvidersConfig, relay_ids: &[String]) -> Result<RelayBatchPreview, String> {
	use sha2::{Digest, Sha256};
	if relay_ids.is_empty() || relay_ids.iter().collect::<std::collections::HashSet<_>>().len() != relay_ids.len() { return Err("请选择供应商，且不能重复选择".into()); }
	let mut names = Vec::new();
	for id in relay_ids { names.push(config.relays.iter().find(|relay| &relay.id == id).ok_or("所选供应商已不存在，请重新加载预览")?.name.clone()); }
	let model_count = config.relays.iter().filter(|relay| relay_ids.contains(&relay.id)).map(|relay| relay.models.len()).sum();
	let token = format!("{:x}", Sha256::digest(serde_json::to_vec(config).map_err(|_| "无法生成确认预览")?));
	Ok(RelayBatchPreview { token, names, model_count })
}

pub fn batch_relays_in(dir: &Path, relay_ids: &[String], operation: &str, expected_token: &str) -> Result<ProvidersConfig, String> {
	apply(dir, |config| {
		let preview = relay_batch_preview(config, relay_ids)?;
		if preview.token != expected_token { return Err("配置已变化，操作未提交，请重新确认影响预览".into()); }
		match operation {
			"enable" | "disable" => { for relay in &mut config.relays { if relay_ids.contains(&relay.id) { relay.enabled = operation == "enable"; } } }
			"delete" => { config.relays.retain(|relay| !relay_ids.contains(&relay.id)); }
			_ => return Err("未知批量操作".into()),
		}
		Ok(())
	})
}

#[tauri::command]
pub fn preview_relay_batch(relay_ids: Vec<String>) -> std::result::Result<RelayBatchPreview, crate::product_error::ProductError> {
	let result: Result<RelayBatchPreview, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	relay_batch_preview(&load_plain(&agent_dir()?)?, &relay_ids)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn batch_relays(app: tauri::AppHandle, relay_ids: Vec<String>, operation: String, expected_token: String) -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	if operation == "delete" { super::service_connection::ensure_unused(&super::generation::data_dir(&app)?, &relay_ids)?; }
	batch_relays_in(&agent_dir()?, &relay_ids, &operation, &expected_token)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

fn upsert_relay(config: &mut ProvidersConfig, relay: RelaySpec) {
	match config.relays.iter_mut().find(|existing| existing.id == relay.id) {
		Some(existing) => *existing = relay,
		None => config.relays.push(relay),
	}
}

pub fn delete_relay_in(dir: &Path, relay_id: &str) -> Result<ProvidersConfig, String> {
	apply(dir, |config| {
		if !config.relays.iter().any(|relay| relay.id == relay_id) {
			return Err("找不到要删除的中转".into());
		}
		config.relays.retain(|relay| relay.id != relay_id);
		Ok(())
	})
}

/// Stopping a relay keeps every model; runtime selection skips them until the
/// relay is enabled again.
pub fn set_relay_enabled_in(dir: &Path, relay_id: &str, enabled: bool) -> Result<ProvidersConfig, String> {
	apply(dir, |config| {
		let Some(relay) = config.relays.iter_mut().find(|relay| relay.id == relay_id) else {
			return Err("找不到该中转".into());
		};
		relay.enabled = enabled;
		Ok(())
	})
}

pub fn set_usd_cny_rate_in(dir: &Path, rate: f64) -> Result<ProvidersConfig, String> {
	apply(dir, |config| {
		config.usd_cny_rate = rate;
		Ok(())
	})
}

// --- tauri commands ----------------------------------------------------------

fn agent_dir() -> Result<std::path::PathBuf, String> {
	super::get_pi_agent_dir().ok_or("无法确定 pi 配置目录".to_string())
}

#[tauri::command]
pub fn list_providers() -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	load_plain(&agent_dir()?)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn list_model_runtime() -> std::result::Result<Vec<RuntimeOffer>, crate::product_error::ProductError> {
	let result: Result<Vec<RuntimeOffer>, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	Ok(runtime_offers(&load_plain(&agent_dir()?)?))

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn save_relay(relay: RelaySpec, test_request_ids: Option<Vec<String>>) -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	let dir = agent_dir()?;
	let name = relay.name.trim().to_lowercase();
	let config = provider_models::save_relay_in(&dir, relay)?;
	if let Some(saved) = config.relays.iter().find(|relay| relay.name.to_lowercase() == name) { crate::settings_metadata::promote(&dir, &config, &saved.id, &test_request_ids.unwrap_or_default()); }
	Ok(config)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn delete_relay(app: tauri::AppHandle, relay_id: String) -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	super::service_connection::ensure_unused(&super::generation::data_dir(&app)?, std::slice::from_ref(&relay_id))?;
	delete_relay_in(&agent_dir()?, &relay_id)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn set_relay_enabled(relay_id: String, enabled: bool) -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	set_relay_enabled_in(&agent_dir()?, &relay_id, enabled)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub fn set_usd_cny_rate(rate: f64) -> std::result::Result<ProvidersConfig, crate::product_error::ProductError> {
	let result: Result<ProvidersConfig, String> = (|| {
	if !rate.is_finite() || !(0.01..=100.0).contains(&rate) {
		return Err("汇率必须在 0.01 到 100 之间".into());
	}
	let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
	set_usd_cny_rate_in(&agent_dir()?, rate)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[cfg(test)]
mod tests {
	use super::*;
	fn dir(label: &str) -> std::path::PathBuf {
		let path = std::env::temp_dir().join(format!("skiff-v7-{label}-{}-{}", std::process::id(), next_id()));
		std::fs::create_dir_all(&path).unwrap(); path
	}
	fn legacy() -> Value { json!({"version":5, "relays":[{"id":"r1","name":"First","baseUrl":"http://127.0.0.1/v1","apiKey":"test","enabled":true}],
		"families":[{"id":"kimi","displayName":"Kimi","routes":[{"id":"old-route","relayId":"r1","enabled":true,"vision":true,"reasoning":true,"tools":false,"streaming":false,"thinkingLevels":["low","high"],
		"models":[{"modelId":"shared","contextWindow":128000,"maxTokens":8192,"inputCost":2}]}]}]}) }
	fn write_legacy(path: &Path, value: &Value) -> Vec<u8> { let bytes = serde_json::to_vec(value).unwrap(); std::fs::write(config_path(path), &bytes).unwrap(); bytes }
	#[test]
	fn migration_expands_defaults_preserves_backup_and_is_idempotent() {
		let path = dir("inherit"); let original = write_legacy(&path, &legacy());
		let config = load_plain(&path).unwrap(); let entry = &config.relays[0].models[0];
		assert_eq!(config.version,7);
		assert_eq!(entry.model.vision,Some(true)); assert_eq!(entry.model.thinking_levels.as_ref().unwrap(), &vec!["low".to_string(),"high".into()]);
		assert!(!entry.tools && !entry.streaming && entry.enabled && entry.reasoning);
		assert_eq!(entry.legacy_route_ids,vec!["old-route"]);
		assert_eq!(entry.legacy_provider_keys,vec!["skiff-relay-r1-kimi"]);
		let saved: Value = serde_json::from_slice(&std::fs::read(config_path(&path)).unwrap()).unwrap();
		assert!(saved.get("families").is_none(), "the retired family layer is never written back");
		assert_eq!(std::fs::read(path.join("skiff-families.pre-v7.bak.json")).unwrap(),original);
		let bytes = std::fs::read(config_path(&path)).unwrap(); load_plain(&path).unwrap(); assert_eq!(std::fs::read(config_path(&path)).unwrap(),bytes);
		let offers = runtime_offers(&config); assert_eq!(offers[0].provider_key,"skiff-relay-r1");
		assert_eq!(offers[0].thinking_levels, vec!["off","low","high"]);
		let projected = providers::read_config(&path.join("models.json")).unwrap();
		assert_eq!(projected["providers"]["skiff-relay-r1"]["models"][0]["thinkingLevelMap"]["xhigh"],Value::Null);
		std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn legacy_route_and_excluded_model_stay_disabled_independently_of_provider() {
		for reason in ["route", "excluded", "provider"] {
			let path=dir(reason); let mut value=legacy();
			if reason=="route" { value["families"][0]["routes"][0]["enabled"]=json!(false); }
			if reason=="excluded" { value["relays"][0]["excludedModelIds"]=json!(["shared"]); }
			if reason=="provider" { value["relays"][0]["enabled"]=json!(false); }
			write_legacy(&path,&value); let config=load_plain(&path).unwrap();
			assert!(runtime_offers(&config).is_empty()); assert_eq!(config.relays[0].models[0].enabled,reason=="provider");
			let enabled=set_relay_enabled_in(&path,"r1",true).unwrap(); assert_eq!(runtime_offers(&enabled).len(),usize::from(reason=="provider"));
			let mut relay=enabled.relays[0].clone(); relay.models[0].enabled=true;
			let restored=provider_models::save_relay_in(&path,relay).unwrap(); assert_eq!(runtime_offers(&restored).len(),1); assert!(restored.relays[0].models[0].model.vision.unwrap());
			std::fs::remove_dir_all(path).unwrap();
		}
	}
	#[test]
	fn duplicate_models_merge_only_if_their_expanded_configuration_agrees() {
		for conflict in [false,true] {
			let path=dir("duplicate"); let mut value=legacy(); let mut duplicate=value["families"][0]["routes"][0].clone(); duplicate["id"]=json!("other");
			if conflict { duplicate["models"][0]["inputCost"]=json!(99); }
			value["families"][0]["routes"].as_array_mut().unwrap().push(duplicate); let original=write_legacy(&path,&value);
			let result=load_plain(&path);
			if conflict { assert!(result.is_err()); assert_eq!(std::fs::read(config_path(&path)).unwrap(),original); assert!(!path.join("models.json").exists()); }
			else { let config=result.unwrap(); assert_eq!(config.relays[0].models.len(),1); assert_eq!(config.relays[0].models[0].legacy_route_ids.len(),2); }
			std::fs::remove_dir_all(path).unwrap();
		}
	}
	#[test]
	fn migration_write_failure_rolls_back_original_config_and_projection() {
		let path=dir("rollback"); let original=write_legacy(&path,&legacy()); std::fs::write(path.join("models.json"),b"{\"providers\":{\"external\":{}}}").unwrap();
		std::fs::write(path.join("auth.json"),b"invalid").unwrap(); let models=std::fs::read(path.join("models.json")).unwrap();
		assert!(load(&path).is_err()); assert_eq!(std::fs::read(config_path(&path)).unwrap(),original); assert_eq!(std::fs::read(path.join("models.json")).unwrap(),models);
		assert_eq!(std::fs::read(path.join("skiff-families.pre-v7.bak.json")).unwrap(),original); std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn migration_preserves_each_source_when_an_older_backup_exists() {
		let path = dir("backup-retry");
		let older = b"previous migration source";
		std::fs::write(path.join("skiff-families.pre-v7.bak.json"), older).unwrap();
		let original = write_legacy(&path, &legacy());
		load(&path).unwrap();
		assert_eq!(std::fs::read(path.join("skiff-families.pre-v7.bak.json")).unwrap(), older);
		assert!(std::fs::read_dir(&path).unwrap().flatten().any(|entry| entry.file_name().to_string_lossy().ends_with(".bak.json") && std::fs::read(entry.path()).unwrap() == original));
		std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn a_v6_file_drops_the_family_layer_and_keeps_its_models() {
		let path = dir("v6");
		let value = json!({"version":6, "usdCnyRate":7.1, "relays":[{"id":"r1","name":"First","baseUrl":"https://relay.example.com/v1","apiKey":"test","enabled":true,
			"models":[{"modelId":"shared","familyId":"kimi","contextWindow":128000,"maxTokens":8192,"inputCost":2,"legacyProviderKeys":["skiff-relay-r1-kimi"]}]}],
			"families":[{"id":"kimi","displayName":"Kimi","routes":[]}]});
		let original = write_legacy(&path, &value);
		let config = load_plain(&path).unwrap();
		assert_eq!(config.version, 7);
		assert_eq!(config.usd_cny_rate, 7.1);
		assert_eq!(config.relays[0].models[0].legacy_provider_keys, vec!["skiff-relay-r1-kimi"]);
		let saved: Value = serde_json::from_slice(&std::fs::read(config_path(&path)).unwrap()).unwrap();
		assert!(saved.get("families").is_none());
		assert!(saved["relays"][0]["models"][0].get("familyId").is_none());
		assert_eq!(std::fs::read(path.join("skiff-families.pre-v7.bak.json")).unwrap(), original);
		// Rewritten files are never migrated twice.
		let bytes = std::fs::read(config_path(&path)).unwrap(); load_plain(&path).unwrap(); assert_eq!(std::fs::read(config_path(&path)).unwrap(), bytes);
		std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn deepseek_compatibility_follows_the_model_identity() {
		let relay = |base_url: &str| -> RelaySpec { serde_json::from_value(json!({"id":"r1","name":"R","baseUrl":base_url,"apiKey":"k"})).unwrap() };
		let entry = |model_id: &str| -> ProviderModel { serde_json::from_value(json!({"modelId":model_id,"contextWindow":128000,"maxTokens":8192})).unwrap() };
		let official = provider_models::projection(&entry("deepseek-chat"), &relay("https://api.deepseek.com/v1"));
		assert_eq!(official["compat"]["thinkingFormat"], json!("deepseek"));
		assert_eq!(official["compat"]["requiresReasoningContentOnAssistantMessages"], json!(true));
		// A relay on its own domain still serves DeepSeek models: the model ID carries the dialect.
		let resold = provider_models::projection(&entry("deepseek-ai/DeepSeek-V3"), &relay("https://api.siliconflow.cn/v1"));
		assert_eq!(resold["compat"]["thinkingFormat"], json!("deepseek"));
		assert_eq!(resold["compat"]["requiresReasoningContentOnAssistantMessages"], json!(true));
		let other = provider_models::projection(&entry("kimi-k2"), &relay("https://api.moonshot.cn/v1"));
		assert_eq!(other["compat"], json!({"supportsDeveloperRole": false}));
		let anthropic = provider_models::projection(&entry("deepseek-chat"), &serde_json::from_value::<RelaySpec>(json!({"id":"a","name":"A","baseUrl":"https://api.deepseek.com/v1","apiKey":"k","protocol":"anthropic"})).unwrap());
		assert_eq!(anthropic["compat"], Value::Null);
	}
	#[test]
	fn undeclared_capabilities_default_to_image_input_and_every_thinking_level() {
		let relay: RelaySpec = serde_json::from_value(json!({"id":"r1","name":"R","baseUrl":"https://relay.example.com/v1","apiKey":"k"})).unwrap();
		let entry: ProviderModel = serde_json::from_value(json!({"modelId":"custom","contextWindow":128000,"maxTokens":8192,"reasoning":true})).unwrap();
		let projected = provider_models::projection(&entry, &relay);
		assert_eq!(projected["input"], json!(["text", "image"]));
		assert_eq!(projected["inputLimits"]["images"]["resize"]["maxWidth"], json!(1568));
		assert_eq!(projected["thinkingLevelMap"]["xhigh"], json!("xhigh"));
		assert_eq!(projected["thinkingLevelMap"]["max"], json!("max"));
		let mut config = ProvidersConfig::default();
		let mut relay = relay.clone();
		relay.models.push(entry);
		config.relays.push(relay);
		let offers = runtime_offers(&config);
		assert!(offers[0].vision);
		assert_eq!(offers[0].thinking_levels, vec!["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
	}
	#[test]
	fn provider_projection_uses_per_model_capabilities_and_preserves_external_config() {
		let path=dir("projection"); write_legacy(&path,&legacy()); let mut config=load_plain(&path).unwrap();
		let mut second=config.relays[0].models[0].clone(); second.model.model_id="other".into(); second.streaming=true; second.tools=true; second.reasoning=false; second.model.vision=Some(false);
		config.relays[0].models.push(second); let mut relay=config.relays[0].clone(); relay.id="r2".into(); relay.name="Second".into(); config.relays.push(relay);
		providers::atomic_write(&path.join("models.json"),&json!({"providers":{"external":{"anything":1}}})).unwrap(); save(&path,&config).unwrap();
		let models=providers::read_config(&path.join("models.json")).unwrap(); assert_eq!(models["providers"]["external"]["anything"],1);
		assert_eq!(models["providers"]["skiff-relay-r1"]["models"][1]["input"],json!(["text"]));
		assert_eq!(runtime_offers(&config).len(),4);
		let mut cmd=std::process::Command::new("pi"); prepare_runtime(&path,&mut cmd).unwrap();
		let runtime: Value=serde_json::from_slice(&std::fs::read(path.join("skiff-provider-runtime.json")).unwrap()).unwrap(); 		assert_eq!(runtime[0]["models"][0]["tools"],false); assert_eq!(runtime[0]["models"][1]["tools"],true);
		std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn vision_models_project_an_image_resize_limit() {
		let path = dir("vision-limit"); write_legacy(&path, &legacy()); let config = load_plain(&path).unwrap();
		let projected = provider_models::projection(config.relays[0].models.first().unwrap(), &config.relays[0]);
		assert_eq!(projected["inputLimits"]["images"]["resize"]["maxWidth"], json!(1568));
		assert_eq!(projected["inputLimits"]["images"]["resize"]["maxHeight"], json!(1568));
		assert_eq!(projected["inputLimits"]["images"]["resize"]["maxBytes"], json!(300000));
		assert_eq!(projected["inputLimits"]["images"]["resize"]["jpegQuality"], json!(85));
		std::fs::remove_dir_all(path).unwrap();
	}
	#[test]
	fn validation_preserves_zero_cache_prices_and_rejects_duplicates() {
		let mut config=ProvidersConfig::default(); let mut relay: RelaySpec=serde_json::from_value(json!({"id":"r1","name":"First","baseUrl":"https://example.com/v1","models":[{"modelId":"shared","contextWindow":128000,"maxTokens":8192,"inputCost":2}]})).unwrap();
		relay=normalize_relay(relay,&config).unwrap(); assert_eq!(relay.models[0].model.cache_read_cost,0.0); relay.models.push(relay.models[0].clone()); config.relays.push(relay); assert!(validate_config(&config).is_err());
	}
	#[test]
	fn title_request_follows_each_protocol_shape() {
		let (url, body, auth) = title_request("openai", "https://api.example.com/v1", "key", "model-a", "用户：你好");
		assert_eq!(url, "https://api.example.com/v1/chat/completions");
		assert_eq!(auth, "bearer");
		assert_eq!(body["messages"][1]["content"], json!("用户：你好"));
		assert_eq!(body["max_tokens"], json!(64));
		assert_eq!(body["stream"], json!(false));
		let (url, _body, auth) = title_request("kimi", "https://api.moonshot.cn/v1", "key", "kimi-k2", "p");
		assert!(url.ends_with("/chat/completions") && auth == "bearer");
		let (url, body, auth) = title_request("anthropic", "https://api.anthropic.com", "key", "claude", "p");
		assert!(url.ends_with("/v1/messages") && auth == "anthropic");
		assert_eq!(body["system"].as_str().unwrap().contains("会话标题"), true);
		let (url, _body, auth) = title_request("google-genai", "https://genai.example.com", "key", "gemini", "p");
		assert!(url.contains(":generateContent?key=key") && auth == "query");
	}
	#[test]
	fn title_reply_text_extracts_each_protocol_and_rejects_errors() {
		let encode = |value: serde_json::Value| serde_json::to_vec(&value).unwrap();
		let openai = encode(json!({"choices":[{"message":{"role":"assistant","content":"《登录页》"},"finish_reason":"stop"}]}));
		assert_eq!(title_reply_text("openai", &openai).unwrap(), "《登录页》");
		let openai_blocks = encode(json!({"choices":[{"message":{"role":"assistant","content":[{"type":"text","text":"标题"}]},"finish_reason":"stop"}]}));
		assert_eq!(title_reply_text("openai", &openai_blocks).unwrap(), "标题");
		let anthropic = encode(json!({"type":"message","role":"assistant","stop_reason":"end_turn","content":[{"type":"text","text":" 标题 "}]}));
		assert_eq!(title_reply_text("anthropic", &anthropic).unwrap(), "标题");
		let google = encode(json!({"candidates":[{"finishReason":"STOP","content":{"role":"model","parts":[{"text":"标题"}]}}]}));
		assert_eq!(title_reply_text("google-genai", &google).unwrap(), "标题");
		assert!(title_reply_text("openai", br#"{"error":{"message":"boom"}}"#).is_err());
		assert!(title_reply_text("openai", br#"{"choices":[{"message":{"role":"assistant","content":""},"finish_reason":"stop"}]}"#).is_err());
	}
	}

#[tauri::command]
pub async fn fetch_public_catalog(refresh: Option<bool>) -> std::result::Result<providers::CatalogResponse, crate::product_error::ProductError> {
	let result: Result<providers::CatalogResponse, String> = async {
	providers::public_catalog(&agent_dir()?, refresh.unwrap_or(false)).await

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

///模型发现按供应商协议选择接口：OpenAI 兼容 `/models`、Anthropic `/models` 或 Google `models`。
#[tauri::command]
pub async fn discover_relay_models(base_url: String, api_key: String, protocol: Option<String>) -> std::result::Result<Vec<providers::DiscoveredModel>, crate::product_error::ProductError> {
	let result: Result<Vec<providers::DiscoveredModel>, String> = async {
	providers::discover(&base_url, &api_key, protocol.as_deref()).await

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// Measures the model-list HTTP round trip without making a generation request.
#[tauri::command]
pub async fn probe_relay_endpoint(base_url: String, api_key: String, protocol: Option<String>) -> std::result::Result<TestResult, crate::product_error::ProductError> {
	let result: Result<TestResult, String> = async {
	let mut base = validate_base_url(&base_url)?;
	let key = validate_api_key(&api_key)?;
	let protocol = normalize_protocol(protocol.as_deref());
	if matches!(protocol.as_str(), "openai" | "kimi" | "openai-responses" | "anthropic") {
		let url = reqwest::Url::parse(&base).map_err(|_| "接口地址格式不正确")?;
		if url.path().trim_matches('/').is_empty() { base.push_str("/v1"); }
	}
	let client = reqwest::Client::builder()
		.timeout(std::time::Duration::from_secs(10))
		.redirect(reqwest::redirect::Policy::none())
		.build().map_err(|_| "无法初始化连接")?;
	let mut url = reqwest::Url::parse(&format!("{base}/models")).map_err(|_| "接口地址格式不正确")?;
	if matches!(protocol.as_str(), "google-genai" | "vertex") { url.query_pairs_mut().append_pair("key", &key); }
	let request = client.get(url);
	let request = match protocol.as_str() {
		"anthropic" => request.header("x-api-key", &key).header("anthropic-version", "2023-06-01"),
		"google-genai" | "vertex" => request,
		_ if !key.is_empty() => request.bearer_auth(&key),
		_ => request,
	};
	let started = std::time::Instant::now();
	let response = request.send().await;
	let latency_ms = started.elapsed().as_millis() as u64;
	Ok(match response {
		Ok(response) => {
			let status = response.status();
			let error = if status.is_success() { None } else { Some(match status.as_u16() {
				401 => "密钥无效".into(),
				403 => "访问被拒绝".into(),
				404 => "端点不支持模型列表接口".into(),
				429 => "请求过于频繁，请稍后重试".into(),
				_ => "端点请求失败".into(),
			}) };
			TestResult { ok: status.is_success(), latency_ms, status: Some(status.as_u16()), error }
		}
		Err(error) => TestResult { ok: false, latency_ms, status: None, error: Some(if error.is_timeout() { "连接超时".into() } else { "连接失败，请检查地址和网络".into() }) },
	})

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// 各家族官方模型页（6h 缓存），由前端解析出最新在售模型；失败回退过期缓存。
/// refresh 跳过缓存，成功后重写缓存使 TTL 重新计时。

/// 抓取用户提供的公开模型定价页，由前端解析出模型与价格。
#[tauri::command]
pub async fn fetch_pricing_page(url: String) -> std::result::Result<providers::FetchedPage, crate::product_error::ProductError> {
	let result: Result<providers::FetchedPage, String> = async {
	providers::fetch_pricing_page(&url).await

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// 截图识别导入：把图片与识别指令发给中转的视觉模型，返回原文与用量。
#[tauri::command]
pub async fn extract_pricing_table(base_url: String, api_key: String, model_id: String, instruction: String, images: Vec<String>) -> std::result::Result<providers::ExtractedTable, crate::product_error::ProductError> {
	let result: Result<providers::ExtractedTable, String> = async {
	providers::extract_pricing_table(&base_url, &api_key, &model_id, &instruction, &images).await

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

#[derive(Default)]
struct ProviderTestRequests {
	running: HashMap<String, tauri::async_runtime::Sender<()>>,
	// IPC cancellation can arrive before the test command starts running.
	cancelled: HashMap<String, std::time::Instant>,
}

fn provider_test_requests() -> &'static Mutex<ProviderTestRequests> {
	static REQUESTS: OnceLock<Mutex<ProviderTestRequests>> = OnceLock::new();
	REQUESTS.get_or_init(|| Mutex::new(ProviderTestRequests::default()))
}

/// Dropping the request future closes an in-flight HTTP request, including body reads.
#[tauri::command]
pub fn cancel_provider_test(request_id: String) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	if request_id.is_empty() || request_id.len() > 128 { return Err("测试请求标识无效".into()); }
	let mut requests = provider_test_requests().lock().map_err(|_| "无法停止测试")?;
	requests.cancelled.retain(|_, time| time.elapsed().as_secs() < 60);
	if let Some(sender) = requests.running.get(&request_id) { let _ = sender.try_send(()); }
	else { requests.cancelled.insert(request_id, std::time::Instant::now()); }
	Ok(())

		})();
	result.map_err(crate::product_error::ProductError::from)
}

/// A short completion must contain a real model reply to pass.
#[tauri::command]
pub async fn test_settings_connection(relay: RelaySpec, model_id: String, request_id: String, draft: bool) -> std::result::Result<TestResult, crate::product_error::ProductError> {
	let result: Result<TestResult, String> = async {
	let dir = agent_dir()?;
	test_settings_connection_in(&dir, relay, model_id, request_id, draft).await

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

async fn test_settings_connection_in(dir: &Path, relay: RelaySpec, model_id: String, request_id: String, draft: bool) -> Result<TestResult, String> {
	let ticket = {
		let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?;
		crate::settings_metadata::begin(&dir, &load_plain(&dir)?, &relay, &model_id)
	};
	let result = test_provider_connection(relay.base_url, relay.api_key, model_id, relay.protocol, Some(relay.timeout_seconds), Some(request_id.clone())).await?;
	if let Ok(_guard) = providers::CONFIG_LOCK.lock() { if let Ok(config) = load_plain(&dir) { crate::settings_metadata::finish(&dir, &config, &request_id, ticket, &result, draft); } }
	Ok(result)
}

/// A short completion must contain a real model reply to pass.
/// `protocol` selects the request shape; absent means OpenAI Chat Completions.
#[tauri::command]
pub async fn test_provider_connection(base_url: String, api_key: String, model_id: String, protocol: Option<String>, timeout_seconds: Option<u64>, request_id: Option<String>) -> std::result::Result<TestResult, crate::product_error::ProductError> {
	let result: Result<TestResult, String> = async {
	let protocol = normalize_protocol(protocol.as_deref());
	let Some(request_id) = request_id else {
		return run_provider_test(base_url, api_key, model_id, protocol, timeout_seconds).await;
	};
	if request_id.is_empty() || request_id.len() > 128 { return Err("测试请求标识无效".into()); }
	let (sender, mut receiver) = tauri::async_runtime::channel(1);
	{
		let mut requests = provider_test_requests().lock().map_err(|_| "无法初始化测试")?;
		requests.cancelled.retain(|_, time| time.elapsed().as_secs() < 60);
		if requests.cancelled.remove(&request_id).is_some() { return Err("测试已停止".into()); }
		if requests.running.contains_key(&request_id) { return Err("测试请求标识重复".into()); }
		requests.running.insert(request_id.clone(), sender);
	}
	let mut pending = Box::pin(run_provider_test(base_url, api_key, model_id, protocol, timeout_seconds));
	let result = std::future::poll_fn(|context| {
		if receiver.poll_recv(context).is_ready() { return Poll::Ready(Err("测试已停止".into())); }
		pending.as_mut().poll(context)
	}).await;
	if let Ok(mut requests) = provider_test_requests().lock() { requests.running.remove(&request_id); }
	result

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// The request a protocol's connection test sends: endpoint, JSON body and the
/// auth style. Anthropic and Google each use a different one-shot shape.
fn connection_test_request(protocol: &str, base: &str, key: &str, model: &str) -> (String, Value, &'static str) {
	const PROMPT: &str = "Reply only OK.";
	const MAX_TOKENS: u32 = 128;
	match protocol {
		"anthropic" => (anthropic_messages_url(base), json!({
			"model": model, "max_tokens": MAX_TOKENS,
			"messages": [{ "role": "user", "content": PROMPT }],
		}), "anthropic"),
		"openai-responses" => (format!("{base}/responses"), json!({
			"model": model, "input": PROMPT, "max_output_tokens": MAX_TOKENS,
		}), "bearer"),
		"google-genai" | "vertex" => (format!("{base}/models/{model}:generateContent?key={key}"), json!({
			"contents": [{ "role": "user", "parts": [{ "text": PROMPT }] }],
			"generationConfig": { "maxOutputTokens": MAX_TOKENS },
		}), "query"),
		// `stream` is sent explicitly: some relays type it as a required boolean
		// and reject an omitted field as `stream = None`.
		_ => (format!("{base}/chat/completions"), json!({
			"model": model, "messages": [{ "role": "user", "content": PROMPT }], "max_tokens": MAX_TOKENS, "stream": false,
		}), "bearer"),
	}
}

/// Some gateways only accept streaming requests for particular models. Detect
/// that refusal instead of showing the raw gateway complaint as a test failure.
fn requires_streaming(body: &str) -> bool {
	let lower = body.to_ascii_lowercase();
	if !lower.contains("stream") {
		return false;
	}
	["true", "流式", "required", "only", "必须", "只支持"].iter().any(|hint| lower.contains(hint))
}

/// Fold chat-completion SSE events into the regular reply shape so a streaming
/// retry is judged by its final text, not just by an HTTP 200.
fn validate_stream_test_reply(bytes: &[u8]) -> Result<(), String> {
	let text = String::from_utf8_lossy(bytes);
	let mut content = String::new();
	let mut finish_reason: Option<String> = None;
	let mut refusal = false;
	let mut events = 0;
	for line in text.lines() {
		let Some(data) = line.strip_prefix("data:") else { continue };
		let data = data.trim();
		if data.is_empty() || data == "[DONE]" {
			continue;
		}
		events += 1;
		let event: Value = serde_json::from_str(data).map_err(|_| "流式响应包含无效数据，未收到模型回复".to_string())?;
		if event.get("error").is_some_and(|error| !error.is_null()) {
			return Err("流式响应返回错误对象，未收到模型回复".into());
		}
		let fallback = Value::Null;
		for choice in event["choices"].as_array().into_iter().flatten() {
			let delta = choice.get("delta").or_else(|| choice.get("message")).unwrap_or(&fallback);
			let pieces = &delta["content"];
			if let Some(piece) = pieces.as_str() {
				content.push_str(piece);
			} else {
				for block in pieces.as_array().into_iter().flatten() {
					if block["type"] == "text" {
						if let Some(piece) = block["text"].as_str() { content.push_str(piece); }
					}
				}
			}
			if delta["refusal"].as_str().is_some_and(|text| !text.trim().is_empty()) {
				refusal = true;
			}
			if let Some(reason) = choice["finish_reason"].as_str() {
				finish_reason = Some(reason.to_string());
			}
		}
	}
	if events == 0 {
		return Err("流式响应未包含数据事件，未收到模型回复".into());
	}
	let aggregated = json!({
		"choices": [{
			"message": { "role": "assistant", "content": content, "refusal": if refusal { json!("refused") } else { Value::Null } },
			"finish_reason": finish_reason,
		}]
	});
	validate_test_reply("openai", "application/json", aggregated.to_string().as_bytes())
}

/// HTTP 200 can also be a website, an error envelope or an empty completion.
/// Validate the selected protocol's output, not arbitrary text in the JSON.
fn validate_test_reply(protocol: &str, content_type: &str, bytes: &[u8]) -> Result<(), String> {
	if content_type.to_ascii_lowercase().contains("text/html") || bytes.iter().copied().find(|byte| !byte.is_ascii_whitespace()) == Some(b'<') {
		return Err("接口返回了 HTML 网页，未收到模型回复；请检查 Base URL 是否包含 /v1 等接口前缀".into());
	}
	let value: Value = serde_json::from_slice(bytes).map_err(|_| "接口未返回有效 JSON，未收到模型回复".to_string())?;
	if value.get("error").is_some_and(|error| !error.is_null()) || value.get("errors").is_some_and(|error| !error.is_null()) {
		return Err("接口返回了错误对象，未收到有效模型回复".into());
	}
	let text = |value: &Value| value.as_str().is_some_and(|text| !text.trim().is_empty());
	fn items(value: &Value) -> &[Value] { value.as_array().map(Vec::as_slice).unwrap_or(&[]) }
	let valid = match protocol {
		"anthropic" => value["type"] == "message" && value["role"] == "assistant"
			&& matches!(value["stop_reason"].as_str(), Some("end_turn" | "max_tokens" | "stop_sequence"))
			&& items(&value["content"]).iter().any(|block| block["type"] == "text" && text(&block["text"])),
		"openai-responses" => (value["status"] == "completed"
			|| value["status"] == "incomplete" && value["incomplete_details"]["reason"] == "max_output_tokens")
			&& items(&value["output"]).iter().any(|item| item["type"] == "message" && item["role"] == "assistant"
				&& items(&item["content"]).iter().any(|block| block["type"] == "output_text" && text(&block["text"]))),
		"google-genai" | "vertex" => items(&value["candidates"]).iter().any(|candidate|
			matches!(candidate["finishReason"].as_str(), Some("STOP" | "MAX_TOKENS"))
			&& candidate["content"]["role"] == "model"
			&& items(&candidate["content"]["parts"]).iter().any(|part| part["thought"] != true && text(&part["text"]))),
		_ => items(&value["choices"]).iter().any(|choice|
			matches!(choice["finish_reason"].as_str(), Some("stop" | "length"))
			&& choice["message"]["role"] == "assistant"
			&& choice["message"]["refusal"].is_null()
			&& (text(&choice["message"]["content"]) || items(&choice["message"]["content"]).iter().any(|block| block["type"] == "text" && text(&block["text"])))),
	};
	if valid { Ok(()) } else { Err("未收到有效的模型文本回复或结束状态；空内容、仅推理、拒绝及异常响应不算测试成功".into()) }
}

async fn run_provider_test(base_url: String, api_key: String, model_id: String, protocol: String, timeout_seconds: Option<u64>) -> Result<TestResult, String> {
	let base = validate_base_url(&base_url)?;
	let model = validate_model_id(&model_id)?;
	let key = validate_api_key(&api_key)?;
	if key.is_empty() {
		return Err("请先填写 API Key".into());
	}
	let timeout = timeout_seconds.unwrap_or(20).clamp(5, 600);
	let client = reqwest::Client::builder()
		.timeout(std::time::Duration::from_secs(timeout))
		.redirect(reqwest::redirect::Policy::none())
		.build()
		.map_err(|_| "无法初始化连接".to_string())?;
	let started = std::time::Instant::now();
	let (url, body, auth) = connection_test_request(&protocol, &base, &key, &model);
	let response = match send_provider_test(&client, &url, &body, &auth, &key, &started).await {
		Ok(response) => response,
		Err(result) => return Ok(result),
	};
	let (status, content_type, bytes, latency_ms) = match read_provider_test_response(response, &started).await {
		Ok(value) => value,
		Err(result) => return Ok(result),
	};
	let body_text = String::from_utf8_lossy(&bytes);
	let error = if status.is_success() {
		validate_test_reply(&protocol, &content_type, &bytes).err()
	} else {
		Some(summarize(&body_text.replace(&key, "[密钥已隐藏]")))
	};
	if matches!(protocol.as_str(), "openai" | "kimi") && requires_streaming(&body_text) {
		let mut stream_body = body.clone();
		if let Some(map) = stream_body.as_object_mut() { map.insert("stream".into(), json!(true)); }
		let response = match send_provider_test(&client, &url, &stream_body, &auth, &key, &started).await {
			Ok(response) => response,
			Err(result) => return Ok(result),
		};
		let (status, _, bytes, latency_ms) = match read_provider_test_response(response, &started).await {
			Ok(value) => value,
			Err(result) => return Ok(result),
		};
		let body_text = String::from_utf8_lossy(&bytes);
		let error = if status.is_success() {
			validate_stream_test_reply(&bytes).err()
		} else {
			Some(summarize(&body_text.replace(&key, "[密钥已隐藏]")))
		};
		return Ok(TestResult { ok: error.is_none(), latency_ms, status: Some(status.as_u16()), error });
	}
	Ok(TestResult { ok: error.is_none(), latency_ms, status: Some(status.as_u16()), error })
}

async fn send_provider_test(client: &reqwest::Client, url: &str, body: &Value, auth: &str, key: &str, started: &std::time::Instant) -> Result<reqwest::Response, TestResult> {
	let mut request = client.post(url).json(body);
	request = match auth {
		"anthropic" => request.header("x-api-key", key).header("anthropic-version", "2023-06-01"),
		"query" => request,
		_ => request.bearer_auth(key),
	};
	request.send().await.map_err(|error| TestResult {
		ok: false, latency_ms: started.elapsed().as_millis() as u64, status: None, error: Some(network_error(&error)),
	})
}

async fn read_provider_test_response(mut response: reqwest::Response, started: &std::time::Instant) -> Result<(reqwest::StatusCode, String, Vec<u8>, u64), TestResult> {
	let status = response.status();
	let content_type = response.headers().get(reqwest::header::CONTENT_TYPE).and_then(|value| value.to_str().ok()).unwrap_or("").to_string();
	let mut bytes = Vec::new();
	loop {
		match response.chunk().await {
			Ok(Some(chunk)) => {
				if bytes.len() + chunk.len() > 65_536 {
					return Err(TestResult { ok: false, latency_ms: started.elapsed().as_millis() as u64,
						status: Some(status.as_u16()), error: Some("测试响应过大，无法验证完整模型回复".into()) });
				}
				bytes.extend_from_slice(&chunk);
			}
			Ok(None) => break,
			Err(error) => return Err(TestResult { ok: false, latency_ms: started.elapsed().as_millis() as u64,
				status: Some(status.as_u16()), error: Some(network_error(&error)) }),
		}
	}
	Ok((status, content_type, bytes, started.elapsed().as_millis() as u64))
}

/// The one-shot title request per protocol: endpoint, JSON body and auth style.
/// Shaped like `connection_test_request` but carries a system instruction plus
/// the conversation excerpt, and caps the reply at title length.
fn title_request(protocol: &str, base: &str, key: &str, model: &str, prompt: &str) -> (String, Value, &'static str) {
	const MAX_TOKENS: u32 = 64;
	const SYSTEM: &str = "你是会话标题生成器。为给定的对话生成一个简短标题：中文不超过 15 个字；英文使用 3–6 个单词，尽量不超过 40 个字符，概括对话主题，只输出标题本身，不要引号、书名号或任何解释，使用与用户相同的语言。";
	match protocol {
		"anthropic" => (anthropic_messages_url(base), json!({
			"model": model, "max_tokens": MAX_TOKENS, "system": SYSTEM,
			"messages": [{ "role": "user", "content": prompt }],
		}), "anthropic"),
		"openai-responses" => (format!("{base}/responses"), json!({
			"model": model, "max_output_tokens": MAX_TOKENS,
			"input": [
				{ "role": "system", "content": [{ "type": "input_text", "text": SYSTEM }] },
				{ "role": "user", "content": [{ "type": "input_text", "text": prompt }] },
			],
		}), "bearer"),
		"google-genai" | "vertex" => (format!("{base}/models/{model}:generateContent?key={key}"), json!({
			"systemInstruction": { "parts": [{ "text": SYSTEM }] },
			"contents": [{ "role": "user", "parts": [{ "text": prompt }] }],
			"generationConfig": { "maxOutputTokens": MAX_TOKENS },
		}), "query"),
		// `stream` is sent explicitly: some relays type it as a required boolean.
		_ => (format!("{base}/chat/completions"), json!({
			"model": model,
			"messages": [
				{ "role": "system", "content": SYSTEM },
				{ "role": "user", "content": prompt },
			],
			"max_tokens": MAX_TOKENS, "stream": false,
		}), "bearer"),
	}
}

fn title_reply_text(protocol: &str, bytes: &[u8]) -> Result<String, String> {
	let value: Value = serde_json::from_slice(bytes).map_err(|_| "接口未返回有效 JSON，未收到标题".to_string())?;
	if value.get("error").is_some_and(|error| !error.is_null()) || value.get("errors").is_some_and(|error| !error.is_null()) {
		return Err("接口返回了错误对象，未收到标题".into());
	}
	fn items(value: &Value) -> &[Value] { value.as_array().map(Vec::as_slice).unwrap_or(&[]) }
	let text = match protocol {
		"anthropic" => items(&value["content"]).iter().find(|block| block["type"] == "text").and_then(|block| block["text"].as_str()),
		"openai-responses" => items(&value["output"]).iter()
			.find(|item| item["type"] == "message" && item["role"] == "assistant")
			.and_then(|item| items(&item["content"]).iter().find(|block| block["type"] == "output_text").and_then(|block| block["text"].as_str())),
		"google-genai" | "vertex" => items(&value["candidates"]).iter()
			.find(|candidate| matches!(candidate["finishReason"].as_str(), Some("STOP" | "MAX_TOKENS")))
			.and_then(|candidate| items(&candidate["content"]["parts"]).iter().find(|part| part["thought"] != true).and_then(|part| part["text"].as_str())),
		_ => {
			let message = &value["choices"][0]["message"];
			message["content"].as_str().or_else(||
				items(&message["content"]).iter().find(|block| block["type"] == "text").and_then(|block| block["text"].as_str()))
		},
	};
	text.map(str::trim).filter(|text| !text.is_empty()).map(str::to_string).ok_or_else(|| "未收到模型文本回复，无法生成标题".into())
}

/// Generates a conversation title with one minimal HTTP request — no pi
/// process, no agent system prompt and no tools. The relay is resolved here
/// and its key decrypted in place, so the credential never crosses IPC for
/// this call. Failures surface as errors and the caller tries its backup.
#[tauri::command]
pub async fn generate_chat_title(relay_id: String, model_id: String, prompt: String) -> std::result::Result<String, crate::product_error::ProductError> {
	let result: Result<String, String> = async {
	let dir = agent_dir()?;
	let config = { let _guard = providers::CONFIG_LOCK.lock().map_err(|_| "配置锁异常")?; load_plain(&dir)? };
	let relay = config.relays.iter().find(|relay| relay.id == relay_id && relay.enabled).ok_or("标题模型所属的供应商不存在或已停用")?;
	let key = validate_api_key(&relay.api_key)?;
	if key.is_empty() {
		return Err(format!("{} 未填写 API Key", relay.name));
	}
	let model = validate_model_id(&model_id)?;
	let mut base = validate_base_url(&relay.base_url)?;
	let protocol = normalize_protocol(relay.protocol.as_deref());
	if matches!(protocol.as_str(), "openai" | "kimi" | "openai-responses" | "anthropic") {
		let url = reqwest::Url::parse(&base).map_err(|_| "接口地址格式不正确")?;
		if url.path().trim_matches('/').is_empty() { base.push_str("/v1"); }
	}
	let client = reqwest::Client::builder()
		// Titles must fail fast and hand over to the backup model, never wait
		// out a relay's full conversation timeout.
		.timeout(std::time::Duration::from_secs(u64::from(relay.timeout_seconds).clamp(5, 30)))
		.redirect(reqwest::redirect::Policy::none())
		.build()
		.map_err(|_| "无法初始化连接".to_string())?;
	let (url, body, auth) = title_request(&protocol, &base, &key, &model, &prompt);
	let mut request = client.post(url).json(&body);
	request = match auth {
		"anthropic" => request.header("x-api-key", &key).header("anthropic-version", "2023-06-01"),
		"query" => request,
		_ => request.bearer_auth(&key),
	};
	let response = request.send().await.map_err(|error| network_error(&error))?;
	let status = response.status();
	let bytes = response.bytes().await.map_err(|error| network_error(&error))?;
	if !status.is_success() {
		let body = String::from_utf8_lossy(&bytes);
		return Err(summarize(&body.replace(&key, "[密钥已隐藏]")));
	}
	title_reply_text(&protocol, &bytes)

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

/// Short, log-safe excerpt of a provider error body.
fn summarize(body: &str) -> String {
	let collapsed: String = body.split_whitespace().collect::<Vec<_>>().join(" ");
	if collapsed.is_empty() {
		return "响应体为空".into();
	}
	let mut text: String = collapsed.chars().take(200).collect();
	if collapsed.chars().count() > 200 {
		text.push('…');
	}
	text
}

fn network_error(error: &reqwest::Error) -> String {
	if error.is_timeout() {
		"请求超时".into()
	} else if error.is_connect() {
		"无法连接，请检查 Base URL 与网络".into()
	} else {
		"请求失败".into()
	}
}

#[cfg(test)]
mod connection_test_tests {
	use super::*;
	use std::io::{Read, Write};
	use std::net::TcpListener;
	use std::sync::mpsc;
	use std::time::{Duration, Instant};

	fn test_reply(protocol: &str, body: &str, content_type: &str, extra_length: usize) -> TestResult {
		let listener = TcpListener::bind("127.0.0.1:0").unwrap();
		let address = listener.local_addr().unwrap();
		let body = body.to_string();
		let content_type = content_type.to_string();
		let server = std::thread::spawn(move || {
			let (mut socket, _) = listener.accept().unwrap();
			socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
			let mut bytes = Vec::new(); let mut buffer = [0u8; 4096];
			loop {
				let n = socket.read(&mut buffer).unwrap(); if n == 0 { break; } bytes.extend_from_slice(&buffer[..n]);
				if let Some(offset) = bytes.windows(4).position(|part| part == b"\r\n\r\n") {
					let headers = String::from_utf8_lossy(&bytes[..offset]).to_lowercase();
					let length = headers.lines().find_map(|line| line.strip_prefix("content-length:").and_then(|s| s.trim().parse::<usize>().ok())).unwrap();
					if bytes.len() >= offset + 4 + length { break; }
				}
			}
			let _ = write!(socket, "HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len() + extra_length);
		});
		let result = tauri::async_runtime::block_on(test_provider_connection(format!("http://{address}/v1"), "test-key".into(), "test-model".into(), Some(protocol.into()), Some(5), None)).unwrap();
		server.join().unwrap();
		result
	}

	fn read_http_request(socket: &mut std::net::TcpStream) -> String {
		socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
		let mut bytes = Vec::new(); let mut buffer = [0u8; 4096];
		loop {
			let count = socket.read(&mut buffer).unwrap(); if count == 0 { break; }
			bytes.extend_from_slice(&buffer[..count]);
			if let Some(offset) = bytes.windows(4).position(|part| part == b"\r\n\r\n") {
				let headers = String::from_utf8_lossy(&bytes[..offset]).to_lowercase();
				let length = headers.lines().find_map(|line| line.strip_prefix("content-length:").and_then(|s| s.trim().parse::<usize>().ok())).unwrap();
				if bytes.len() >= offset + 4 + length { break; }
			}
		}
		String::from_utf8(bytes).unwrap()
	}

	#[test]
	fn stream_only_model_is_retried_with_streaming_and_validated() {
		let listener = TcpListener::bind("127.0.0.1:0").unwrap();
		let address = listener.local_addr().unwrap();
		let refusal = r#"{"error":{"message":"请求未被接受：该模型目前只支持流式输出，请设置 stream: true 后重试。","type":"invalid_request_error"}}"#;
		let sse = "data: {\"choices\":[{\"delta\":{\"content\":\"O\"},\"finish_reason\":null}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"K\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
		let server = std::thread::spawn(move || {
			let mut requests = Vec::new();
			for (status, content_type, body) in [
				("HTTP/1.1 400 Bad Request", "application/json", refusal),
				("HTTP/1.1 200 OK", "text/event-stream", sse),
			] {
				let (mut socket, _) = listener.accept().unwrap();
				requests.push(read_http_request(&mut socket));
				write!(socket, "{status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
			}
			requests
		});
		let result = tauri::async_runtime::block_on(test_provider_connection(format!("http://{address}/v1"), "test-key".into(), "stream-only".into(), None, Some(5), None)).unwrap();
		let requests = server.join().unwrap();
		assert!(result.ok, "{:?}", result.error);
		assert_eq!(result.status, Some(200));
		assert_eq!(requests.len(), 2);
		assert!(requests[0].to_ascii_lowercase().contains("\"stream\":false"));
		assert!(requests[1].to_ascii_lowercase().contains("\"stream\":true"));
	}

	#[test]
	fn unrelated_error_is_not_retried_as_streaming() {
		let listener = TcpListener::bind("127.0.0.1:0").unwrap();
		let address = listener.local_addr().unwrap();
		let body = r#"{"error":{"message":"invalid key"}}"#;
		let server = std::thread::spawn(move || {
			let (mut socket, _) = listener.accept().unwrap();
			let request = read_http_request(&mut socket);
			write!(socket, "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
			request
		});
		let result = tauri::async_runtime::block_on(test_provider_connection(format!("http://{address}/v1"), "test-key".into(), "test-model".into(), None, Some(5), None)).unwrap();
		let request = server.join().unwrap();
		assert!(!result.ok);
		assert_eq!(result.status, Some(401));
		assert!(result.error.unwrap().contains("invalid key"));
		assert!(request.to_ascii_lowercase().contains("\"stream\":false"));
	}

	#[test]
	fn stream_validation_requires_a_final_text_reply() {
		assert!(validate_stream_test_reply(b"data: [DONE]\n\n").is_err());
		assert!(validate_stream_test_reply(b"data: {\"error\":{\"message\":\"bad\"}}\n\n").is_err());
		let reasoning = b"data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"thinking\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n";
		assert!(validate_stream_test_reply(reasoning).is_err());
	}

	#[test]
	fn http_200_requires_a_real_protocol_specific_text_reply() {
		let replies = [
			("openai", json!({"choices":[{"message":{"role":"assistant", "content":"OK"}, "finish_reason":"stop"}]})),
			("kimi", json!({"choices":[{"message":{"role":"assistant", "content":"OK"}, "finish_reason":"length"}]})),
			("openai-responses", json!({"status":"completed", "output":[{"type":"message", "role":"assistant", "content":[{"type":"output_text", "text":"OK"}]}]})),
			("anthropic", json!({"type":"message", "role":"assistant", "content":[{"type":"text", "text":"OK"}], "stop_reason":"end_turn"})),
			("google-genai", json!({"candidates":[{"content":{"role":"model", "parts":[{"text":"OK"}]}, "finishReason":"STOP"}]})),
			("vertex", json!({"candidates":[{"content":{"role":"model", "parts":[{"text":"OK"}]}, "finishReason":"MAX_TOKENS"}]})),
		];
		for (protocol, reply) in replies {
			assert!(test_reply(protocol, &reply.to_string(), "application/json", 0).ok, "{protocol}");
			for invalid in ["<!doctype html><html>Website</html>", "", "{}", "{broken", r#"{"error":{"message":"test-key"}}"#,
				r#"{"message":"OK","usage":{"total_tokens":1}}"#] {
				let result = test_reply(protocol, invalid, "application/json", 0);
				assert!(!result.ok, "{protocol}: {invalid}");
				assert_eq!(result.status, Some(200));
				assert!(!result.error.unwrap().contains("test-key"));
			}
			let empty = reply.to_string().replace("OK", "  ");
			assert!(!test_reply(protocol, &empty, "application/json", 0).ok, "{protocol}: empty text");
			assert!(!test_reply(protocol, &reply.to_string(), "text/html; charset=utf-8", 0).ok);
			assert!(!test_reply(protocol, &reply.to_string(), "application/json", 10).ok, "{protocol}: truncated HTTP body");
		}
	}

	#[test]
	fn replies_must_have_final_text_not_only_reasoning_tools_or_refusal() {
		let cases = [
			("openai", json!({"choices":[{"message":{"role":"assistant", "content":null, "reasoning_content":"thinking"}, "finish_reason":"length"}]})),
			("openai", json!({"choices":[{"message":{"role":"assistant", "content":"OK"}, "finish_reason":null}]})),
			("openai", json!({"choices":[{"message":{"role":"user", "content":"OK"}, "finish_reason":"stop"}]})),
			("openai", json!({"choices":[{"message":{"role":"assistant", "content":"OK", "refusal":"refused"}, "finish_reason":"stop"}]})),
			("openai", json!({"choices":[{"message":{"role":"assistant", "tool_calls":[{"function":{"name":"test"}}]}, "finish_reason":"tool_calls"}]})),
			("openai-responses", json!({"status":"failed", "output":[{"type":"message", "role":"assistant", "content":[{"type":"output_text", "text":"OK"}]}]})),
			("openai-responses", json!({"status":"completed", "output":[{"type":"reasoning", "summary":[{"text":"thinking"}]}]})),
			("openai-responses", json!({"status":"completed", "output":[{"type":"message", "role":"assistant", "content":[{"type":"refusal", "refusal":"refused"}]}]})),
			("anthropic", json!({"type":"message", "role":"assistant", "content":[{"type":"thinking", "thinking":"thinking"}], "stop_reason":"max_tokens"})),
			("anthropic", json!({"type":"message", "role":"assistant", "content":[{"type":"text", "text":"OK"}], "stop_reason":"refusal"})),
			("google-genai", json!({"candidates":[{"content":{"role":"model", "parts":[{"text":"thinking", "thought":true}]}, "finishReason":"STOP"}]})),
			("vertex", json!({"candidates":[{"content":{"role":"model", "parts":[{"text":"OK"}]}, "finishReason":"SAFETY"}]})),
		];
		for (protocol, reply) in cases {
			assert!(validate_test_reply(protocol, "application/json", reply.to_string().as_bytes()).is_err(), "{protocol}: {reply}");
		}
		let valid = json!({"choices":[{"message":{"role":"assistant", "content":[{"type":"text", "text":"OK"}]}, "finish_reason":"stop"}]}).to_string();
		assert!(validate_test_reply("openai", "application/json", valid.as_bytes()).is_ok());
		assert!(!test_reply("openai", &format!("{valid}{}", " ".repeat(65_536)), "application/json", 0).ok);
	}

	fn stops_stalled_request(send_headers: bool) {
		let listener = TcpListener::bind("127.0.0.1:0").unwrap();
		let address = listener.local_addr().unwrap();
		let (ready_tx, ready_rx) = mpsc::channel();
		let (release_tx, release_rx) = mpsc::channel();
		let server = std::thread::spawn(move || {
			let (mut socket, _) = listener.accept().unwrap();
			socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
			let mut buffer = [0; 4096];
			let _ = socket.read(&mut buffer).unwrap();
			if send_headers {
				socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\n{").unwrap();
			}
			ready_tx.send(()).unwrap();
			let _ = release_rx.recv_timeout(Duration::from_secs(5));
		});
		let request_id = format!("cancel-{address}-{send_headers}");
		let token = request_id.clone();
		let (done_tx, done_rx) = mpsc::channel();
		tauri::async_runtime::spawn(async move {
			let result = test_provider_connection(format!("http://{address}/v1"), "test-key".into(), "test-model".into(), None, Some(60), Some(token)).await;
			let _ = done_tx.send(result);
		});
		ready_rx.recv_timeout(Duration::from_secs(5)).unwrap();
		let stopped = Instant::now();
		cancel_provider_test(request_id.clone()).unwrap();
		let result = done_rx.recv_timeout(Duration::from_secs(2));
		let _ = release_tx.send(());
		server.join().unwrap();
		assert_eq!(result.unwrap().err().unwrap().to_string(), "测试已停止");
		assert!(stopped.elapsed() < Duration::from_secs(2));
		assert!(!provider_test_requests().lock().unwrap().running.contains_key(&request_id));
	}

	#[test]
	fn stopping_cancels_waiting_for_headers() { stops_stalled_request(false); }

	#[test]
	fn stopping_cancels_waiting_for_body() { stops_stalled_request(true); }

	#[test]
	fn stopping_before_registration_does_not_send_a_request() {
		let request_id = "cancel-before-start".to_string();
		cancel_provider_test(request_id.clone()).unwrap();
		let result = tauri::async_runtime::block_on(test_provider_connection("http://127.0.0.1:1/v1".into(), "test-key".into(), "test-model".into(), None, Some(60), Some(request_id)));
		assert_eq!(result.err().unwrap().to_string(), "测试已停止");
	}

	#[test]
	fn settings_tests_persist_protocol_specific_results_and_cancellation_keeps_history() {
		let dir = std::env::temp_dir().join(format!("skiff-settings-http-{}", next_id()));
		for (index, protocol) in ["openai", "kimi", "openai-responses", "anthropic", "google-genai", "vertex"].iter().enumerate() {
			let listener = TcpListener::bind("127.0.0.1:0").unwrap();
			let address = listener.local_addr().unwrap();
			let response_protocol = *protocol;
			let server = std::thread::spawn(move || {
				let (mut socket, _) = listener.accept().unwrap();
				socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
				let mut bytes = Vec::new(); let mut buffer = [0u8; 4096];
				loop {
					let n = socket.read(&mut buffer).unwrap(); if n == 0 { break; } bytes.extend_from_slice(&buffer[..n]);
					if let Some(offset) = bytes.windows(4).position(|part| part == b"\r\n\r\n") {
						let headers = String::from_utf8_lossy(&bytes[..offset]).to_lowercase();
						let length = headers.lines().find_map(|line| line.strip_prefix("content-length:").and_then(|s| s.trim().parse::<usize>().ok())).unwrap();
						if bytes.len() >= offset + 4 + length { break; }
					}
				}
				let body = match response_protocol {
					"anthropic" => json!({"type":"message", "role":"assistant", "content":[{"type":"text", "text":"OK"}], "stop_reason":"end_turn"}),
					"openai-responses" => json!({"status":"completed", "output":[{"type":"message", "role":"assistant", "content":[{"type":"output_text", "text":"OK"}]}]}),
					"google-genai" => json!({"candidates":[{"content":{"role":"model", "parts":[{"text":"OK"}]}, "finishReason":"STOP"}]}),
					"vertex" => json!({"error":{"message":"invalid key"}}),
					_ => json!({"choices":[{"message":{"role":"assistant", "content":"OK"}, "finish_reason":"stop"}]}),
				}.to_string();
				write!(socket, "HTTP/1.1 {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}", if index == 5 { "401 Unauthorized" } else { "200 OK" }, body.len()).unwrap();
				String::from_utf8(bytes).unwrap()
			});
			let mut config = ProvidersConfig::default();
			config.relays.push(serde_json::from_value(json!({"id":"test", "name":"Test", "baseUrl":format!("http://{address}/v1"), "apiKey":"dummy-only", "protocol":protocol, "timeoutSeconds":5})).unwrap());
			config.relays[0].models = serde_json::from_value(json!([{"modelId":"actual/model", "contextWindow":32000, "maxTokens":4096}])).unwrap();
			save(&dir, &config).unwrap();
			let result = tauri::async_runtime::block_on(test_settings_connection_in(&dir, config.relays[0].clone(), "actual/model".into(), format!("settings-{protocol}"), false)).unwrap();
			assert_eq!(result.ok, index != 5);
			let request = server.join().unwrap().to_lowercase();
			if *protocol == "anthropic" { assert!(request.contains("x-api-key: dummy-only")); assert!(request.contains("/v1/messages")); }
			else if ["google-genai", "vertex"].contains(protocol) { assert!(request.contains("generatecontent?key=dummy-only")); assert!(!request.contains("authorization:")); }
			else { assert!(request.contains("authorization: bearer dummy-only")); }
			let records = crate::settings_metadata::query(&dir, &config).tests;
			assert_eq!(records.len(), 1); assert_eq!(records[0].ok, result.ok); assert!(!records[0].config_changed);
			let cancelled = format!("settings-cancel-{protocol}"); cancel_provider_test(cancelled.clone()).unwrap();
			assert!(tauri::async_runtime::block_on(test_settings_connection_in(&dir, config.relays[0].clone(), "actual/model".into(), cancelled, false)).is_err());
			assert_eq!(crate::settings_metadata::query(&dir, &config).tests[0].completed_at, records[0].completed_at);
		}
		let _ = std::fs::remove_dir_all(dir);
	}

}
