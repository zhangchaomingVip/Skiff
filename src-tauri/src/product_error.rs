//! Stable IPC error envelopes. Internal diagnostics and legacy persisted messages
//! are adapted here; translated text never participates in retry or permission logic.
use std::{collections::BTreeMap, sync::OnceLock};
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize)]
pub struct ProductError {
	pub code: String,
	#[serde(skip_serializing_if = "BTreeMap::is_empty")]
	pub params: BTreeMap<String, String>,
	#[serde(skip_serializing_if = "Option::is_none")]
	pub detail: Option<String>,
	/// Retained for diagnostics and compatibility with internal callers.
	#[serde(skip_serializing_if = "Option::is_none")]
	pub original: Option<String>,
}

#[derive(Deserialize)]
struct Entry { code: String, zh: String }
fn entries() -> &'static [Entry] {
	static ENTRIES: OnceLock<Vec<Entry>> = OnceLock::new();
	ENTRIES.get_or_init(|| {
		let mut entries: Vec<Entry> = serde_json::from_str(include_str!("../../src/i18n/nativeCatalog.json")).expect("checked product message catalog");
		// Specific templates precede broad legacy wrappers such as "{context} failed".
		entries.sort_by_key(|entry| {
			let literal_size = entry.zh.split("{{").map(|part| part.split_once("}}").map_or(part.len(), |(_, suffix)| suffix.len())).sum::<usize>();
			std::cmp::Reverse(literal_size)
		});
		entries
	})
}

fn parameters(template: &str, value: &str) -> Option<BTreeMap<String, String>> {
	let mut params = BTreeMap::new();
	let mut template = template;
	let mut remaining = value;
	while let Some(start) = template.find("{{") {
		remaining = remaining.strip_prefix(&template[..start])?;
		let rest = &template[start + 2..];
		let end = rest.find("}}")?;
		let name = &rest[..end];
		template = &rest[end + 2..];
		let suffix = template.split("{{").next()?;
		let length = if suffix.is_empty() { remaining.len() } else if !template.contains("{{") {
			remaining.strip_suffix(suffix)?.len()
		} else { remaining.find(suffix)? };
		params.insert(name.to_string(), remaining[..length].to_string());
		remaining = &remaining[length..];
	}
	(remaining == template).then_some(params)
}

impl From<String> for ProductError {
	fn from(value: String) -> Self {
		for entry in entries() {
			if let Some(params) = parameters(&entry.zh, &value) {
				return Self { code: format!("native:{}", entry.code), params, detail: None, original: Some(value) };
			}
		}
		Self { code: "native:operationFailed".into(), params: BTreeMap::new(), detail: Some(value), original: None }
	}
}
impl From<ProductError> for String {
	fn from(value: ProductError) -> Self {
		value.original.or(value.detail).unwrap_or(value.code)
	}
}
impl std::fmt::Display for ProductError {
	fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
		f.write_str(self.original.as_deref().or(self.detail.as_deref()).unwrap_or(&self.code))
	}
}
impl std::error::Error for ProductError {}

#[cfg(test)]
mod tests {
	use super::*;
	#[test]
	fn matches_parameters_without_changing_diagnostic_values() {
		let params = parameters("无法读取 {{value0}}：{{value1}}", "无法读取 用户文件：permission denied").unwrap();
		assert_eq!(params["value0"], "用户文件");
		assert_eq!(params["value1"], "permission denied");
		assert!(parameters("无效路径", "无效路径 additional").is_none());
	}
	#[test]
	fn ipc_errors_keep_stable_codes_and_original_details() {
		let known = ProductError::from("项目目录不存在".to_string());
		assert!(known.code.starts_with("native:m"));
		assert!(known.detail.is_none());
		assert_eq!(String::from(known), "项目目录不存在");
		let unknown = ProductError::from("third-party diagnostic".to_string());
		assert_eq!(unknown.code, "native:operationFailed");
		assert_eq!(unknown.detail.as_deref(), Some("third-party diagnostic"));
	}
}
