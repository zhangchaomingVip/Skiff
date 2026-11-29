//! Media services can reference a provider without copying its credentials.
//! Callers snapshot the resolved connection before submitting a job.
use std::path::Path;

pub struct Connection { pub base_url: String, pub api_key: String }

pub fn resolve(relay_id: Option<&str>, base_url: &str, api_key: &str) -> Result<Connection, String> {
	resolve_in(crate::get_pi_agent_dir().as_deref(), relay_id, base_url, api_key)
}

pub fn resolve_in(agent_dir: Option<&Path>, relay_id: Option<&str>, base_url: &str, api_key: &str) -> Result<Connection, String> {
	let (url, sealed) = if let Some(id) = relay_id {
		let dir = agent_dir.ok_or("无法定位引用的供应商，请检查 pi 配置目录")?;
		let config = crate::provider_config::load(dir)?;
		let relay = config.relays.into_iter().find(|relay| relay.id == id).ok_or("引用的供应商已不存在，请重新选择连接")?;
		if !relay.enabled { return Err("引用的供应商已停用，请启用供应商或改用独立配置".into()); }
		(relay.base_url, relay.api_key)
	} else { (base_url.to_string(), api_key.to_string()) };
	let parsed = reqwest::Url::parse(url.trim()).map_err(|_| "连接地址无效，请检查服务配置")?;
	if !["http", "https"].contains(&parsed.scheme()) || parsed.host_str().is_none() || !parsed.username().is_empty() || parsed.password().is_some() || parsed.query().is_some() || parsed.fragment().is_some() {
		return Err("连接地址须为 HTTP(S)，不包含凭据、查询参数或片段".into());
	}
	let key = crate::crypto::open(&sealed).map_err(|_| "无法读取连接密钥，请在连接来源中重新配置")?;
	if key.trim().is_empty() { return Err("连接未配置 API Key，请在连接来源中填写".into()); }
	Ok(Connection { base_url: parsed.as_str().trim_end_matches('/').into(), api_key: key })
}

pub fn key_hint(key: &str) -> String {
	format!("…{}", key.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect::<String>())
}

/// Run under CONFIG_LOCK, also held while saving media references. Reading
/// atomic media config files here avoids taking their job locks in reverse order.
pub fn ensure_unused(dir: &Path, ids: &[String]) -> Result<(), String> {
	let mut names = crate::generation::referenced_services(dir, ids)?;
	names.extend(crate::video_generation::referenced_services(dir, ids)?);
	if !names.is_empty() { return Err(format!("供应商仍被 {} 引用；请先在图片与视频设置中更换连接或删除对应服务", names.join("、"))); }
	Ok(())
}
