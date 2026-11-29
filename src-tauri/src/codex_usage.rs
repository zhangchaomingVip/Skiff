//! Skiff-owned turns only. Never reads Codex transcripts or stores prompts/credentials.
use std::{collections::{HashMap, VecDeque}, path::{Path, PathBuf}};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::Manager;

pub const SAVE_ERROR: &str = "Codex 用量保存失败，本轮统计可能不完整。";
fn now() -> u64 { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64 }
fn hash(value: &str) -> String { format!("{:x}", Sha256::digest(value.as_bytes())) }
fn text(value: &Value) -> Option<String> { value.as_str().filter(|s| !s.is_empty()).map(str::to_owned) }

pub fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
	if let Some(path) = std::env::var_os("SKIFF_USAGE_DIR") { return Ok(PathBuf::from(path)); }
	app.path().app_data_dir().map(|p| p.join("codex-usage")).map_err(|_| SAVE_ERROR.into())
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tokens { pub input: u64, pub output: u64, pub cache_read: u64, pub cache_write: u64 }

#[derive(Clone, Copy, Debug, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Counters {
	input_tokens: u64, output_tokens: u64, cached_input_tokens: u64,
	#[serde(default)] cache_write_input_tokens: u64,
	total_tokens: u64,
}
impl Counters {
	fn read(value: &Value) -> Option<Self> {
		let c: Self = serde_json::from_value(value.clone()).ok()?;
		(c.cached_input_tokens.checked_add(c.cache_write_input_tokens)? <= c.input_tokens
			&& c.input_tokens.checked_add(c.output_tokens)? == c.total_tokens).then_some(c)
	}
	fn delta(self, previous: Self) -> Option<Tokens> {
		let input = self.input_tokens.checked_sub(previous.input_tokens)?;
		let cache_read = self.cached_input_tokens.checked_sub(previous.cached_input_tokens)?;
		let cache_write = self.cache_write_input_tokens.checked_sub(previous.cache_write_input_tokens)?;
		Some(Tokens { input: input.checked_sub(cache_read.checked_add(cache_write)?)?, output: self.output_tokens.checked_sub(previous.output_tokens)?, cache_read, cache_write })
	}
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TurnUsage {
	pub chat_id: String, pub thread_id: String, pub turn_id: String,
	pub model: Option<String>, pub provider: Option<String>, pub started_at: u64,
	pub duration_ms: Option<u64>, pub status: String, pub usage: Option<Tokens>, pub complete: bool,
}
struct TrackedTurn { row: TurnUsage, last: Option<Counters>, gap: bool }
struct Submission { thread: String, model: Option<String>, provider: Option<String>, baseline: Option<Counters>, at: u64 }
enum Pending { Thread, Turn(Submission) }
#[derive(Clone)]
enum Observation { Usage { total: Option<Counters>, last: Option<Counters>, previous: Option<Counters> }, Completed(String) }

pub struct Tracker {
	root: PathBuf, chat: String,
	pending: HashMap<String, Pending>,
	models: HashMap<String, (Option<String>, Option<String>)>,
	totals: HashMap<String, Counters>,
	turns: HashMap<(String, String), TrackedTurn>,
	buffer: VecDeque<(String, String, Observation, u64)>,
	buffer_overflow: bool,
}
impl Tracker {
	pub fn new(root: PathBuf, chat: String) -> Self {
		Self { root, chat, pending: HashMap::new(), models: HashMap::new(), totals: HashMap::new(), turns: HashMap::new(), buffer: VecDeque::new(), buffer_overflow: false }
	}
	// Called before writing stdin so even a fast response can be correlated.
	pub fn sent(&mut self, value: &Value) {
		let Some(id) = value.get("id") else { return; };
		let p = &value["params"];
		let request = match value["method"].as_str() {
			Some("thread/start" | "thread/resume") => Pending::Thread,
			Some("turn/start") => {
				let Some(thread) = text(&p["threadId"]) else { return; };
				let (model, provider) = self.models.get(&thread).cloned().unwrap_or_default();
				Pending::Turn(Submission { model: text(&p["model"]).or(model), provider, baseline: self.totals.get(&thread).copied(), thread, at: now() })
			}
			_ => return,
		};
		self.pending.insert(id.to_string(), request);
	}
	pub fn received(&mut self, value: &Value) -> Result<(), String> {
		if value.get("method").is_none() {
			if let Some(request) = value.get("id").and_then(|id| self.pending.remove(&id.to_string())) {
				if value.get("error").is_some() { self.clear_buffer(); return Ok(()); }
				let result = &value["result"];
				match request {
					Pending::Thread => if let Some(thread) = text(&result["thread"]["id"]) {
						self.models.insert(thread, (text(&result["model"]), text(&result["modelProvider"])));
					},
					Pending::Turn(submission) => if let Some(turn) = text(&result["turn"]["id"]) {
						let key = (submission.thread.clone(), turn.clone());
						// Do not overwrite a recorded identity if a reply is replayed.
						if !self.turns.contains_key(&key) {
							self.models.insert(submission.thread.clone(), (submission.model.clone(), submission.provider.clone()));
							let row = TurnUsage { chat_id: self.chat.clone(), thread_id: submission.thread, turn_id: turn, model: submission.model, provider: submission.provider, started_at: submission.at, duration_ms: None, status: "running".into(), usage: None, complete: false };
							self.turns.insert(key.clone(), TrackedTurn { row, last: submission.baseline, gap: self.buffer_overflow });
							let buffered: Vec<_> = self.buffer.iter().filter(|(thread, turn, _, _)| (thread, turn) == (&key.0, &key.1)).cloned().collect();
							for (_, _, event, at) in buffered { self.apply(&key, event, at); }
							self.clear_buffer();
							self.save(&key)?;
						}
					},
				}
			}
			return Ok(());
		}
		let p = &value["params"];
		let Some(thread) = text(&p["threadId"]) else { return Ok(()); };
		let event = match value["method"].as_str() {
			Some("thread/tokenUsage/updated") => {
				let total = Counters::read(&p["tokenUsage"]["total"]);
				let previous = self.totals.get(&thread).copied();
				if let Some(total) = total { if previous.is_none_or(|p| total.total_tokens >= p.total_tokens) { self.totals.insert(thread.clone(), total); } }
				Observation::Usage { total, last: Counters::read(&p["tokenUsage"]["last"]), previous }
			}
			Some("turn/completed") => Observation::Completed(match p["turn"]["status"].as_str() { Some("completed") => "stop", Some("failed") => "error", Some("interrupted") => "aborted", _ => "incomplete" }.into()),
			_ => return Ok(()),
		};
		let Some(turn) = text(&p["turnId"]).or_else(|| text(&p["turn"]["id"])) else { return Ok(()); };
		let key = (thread.clone(), turn.clone());
		if self.turns.contains_key(&key) {
			if self.apply(&key, event, now()) { self.save(&key)?; }
		} else if self.pending.values().any(|p| matches!(p, Pending::Turn(s) if s.thread == thread)) {
			// Notifications may precede the matching turn/start reply. Buffer only
			// numeric usage/status, never text, and only while our request is pending.
			if self.buffer.len() == 256 { self.buffer.pop_front(); self.buffer_overflow = true; }
			self.buffer.push_back((thread, turn, event, now()));
		}
		Ok(())
	}
	fn clear_buffer(&mut self) {
		if !self.pending.values().any(|p| matches!(p, Pending::Turn(_))) { self.buffer.clear(); self.buffer_overflow = false; }
	}
	fn apply(&mut self, key: &(String, String), event: Observation, at: u64) -> bool {
		let tracked = self.turns.get_mut(key).unwrap();
		match event {
			Observation::Usage { total: Some(total), last, previous } => {
				if tracked.last == Some(total) { return false; }
				// The immediately preceding thread sample may belong to another client.
				// Subtract that baseline too; never charge its increment to our turn.
				let baseline = previous.or(tracked.last);
				let delta = match baseline { Some(previous) => total.delta(previous), None => last.and_then(|c| c.delta(Counters::default())) };
				if let Some(mut delta) = delta {
					if baseline.is_none() && last != Some(total) { tracked.gap = true; }
					if let Some(latest) = last.and_then(|c| c.delta(Counters::default())) {
						// A jump can include an unseen external turn or missed events.
						// Attribute only the latest reported request, never the whole jump.
						if delta != latest {
							tracked.gap = true;
							if latest.input > delta.input || latest.output > delta.output || latest.cache_read > delta.cache_read || latest.cache_write > delta.cache_write { tracked.last = Some(total); tracked.row.complete = false; return true; }
							delta = latest;
						}
					} else { tracked.gap = true; tracked.last = Some(total); tracked.row.complete = false; return true; }
					tracked.last = Some(total);
					let usage = tracked.row.usage.get_or_insert_with(Tokens::default);
					usage.input = usage.input.saturating_add(delta.input); usage.output = usage.output.saturating_add(delta.output);
					usage.cache_read = usage.cache_read.saturating_add(delta.cache_read); usage.cache_write = usage.cache_write.saturating_add(delta.cache_write);
				} else { tracked.gap = true; }
			}
			Observation::Usage { total: None, .. } => tracked.gap = true,
			Observation::Completed(status) => {
				if tracked.row.status != "running" { return false; }
				tracked.row.status = status;
				tracked.row.duration_ms = Some(at.saturating_sub(tracked.row.started_at));
			}
		}
		tracked.row.complete = tracked.row.status != "running" && tracked.row.status != "incomplete" && tracked.row.usage.is_some() && !tracked.gap;
		true
	}
	fn save(&self, key: &(String, String)) -> Result<(), String> {
		let row = &self.turns[key].row;
		let dir = self.root.join(hash(&self.chat));
		std::fs::create_dir_all(&dir).map_err(|_| SAVE_ERROR)?;
		let path = dir.join(format!("{}.json", hash(&serde_json::to_string(key).unwrap())));
		crate::providers::atomic_write(&path, &serde_json::to_value(row).map_err(|_| SAVE_ERROR)?).map_err(|_| SAVE_ERROR.into())
	}
	pub fn disconnected(&mut self) -> Result<(), String> {
		let keys: Vec<_> = self.turns.keys().cloned().collect();
		let mut result = Ok(());
		for key in keys {
			if self.turns[&key].row.status == "running" { self.apply(&key, Observation::Completed("incomplete".into()), now()); }
			// Retry even finished snapshots after a transient write failure.
			if let Err(error) = self.save(&key) { result = Err(error); }
		}
		result
	}
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target { pub chat_id: String, pub thread_id: String }
pub fn read(root: &Path, targets: &[Target]) -> (Vec<TurnUsage>, usize) {
	let mut rows = HashMap::new();
	let mut skipped = 0;
	for target in targets {
		let dir = root.join(hash(&target.chat_id));
		let entries = match std::fs::read_dir(&dir) { Ok(v) => v, Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue, Err(_) => { skipped += 1; continue; } };
		let mut failed = false;
		for entry in entries {
			let Ok(entry) = entry else { failed = true; continue; };
			if entry.path().extension().and_then(|s| s.to_str()) != Some("json") { continue; }
			let row = (|| {
				let meta = entry.metadata().ok()?;
				if !meta.is_file() || meta.len() > 64 * 1024 { return None; }
				serde_json::from_slice::<TurnUsage>(&std::fs::read(entry.path()).ok()?).ok()
			})();
			match row {
				Some(row) if row.chat_id == target.chat_id && row.thread_id == target.thread_id => { rows.insert((row.thread_id.clone(), row.turn_id.clone()), row); }
				Some(_) => {}, None => failed = true,
			}
		}
		if failed { skipped += 1; }
	}
	let mut rows: Vec<_> = rows.into_values().collect();
	rows.sort_by(|a, b| a.started_at.cmp(&b.started_at).then_with(|| a.thread_id.cmp(&b.thread_id)).then_with(|| a.turn_id.cmp(&b.turn_id)));
	(rows, skipped)
}

#[cfg(test)]
#[path = "codex_usage_tests.rs"]
mod tests;
