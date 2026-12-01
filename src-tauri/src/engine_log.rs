//! Durable copy of engine diagnostics. The UI only keeps a rolling in-memory view;
//! a disconnect (especially a helper crash) needs a file we can hand to bug reports.
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use chrono::{Local, NaiveDate};

const RETENTION_DAYS: i64 = 30;
const PRUNE_INTERVAL: Duration = Duration::from_secs(60 * 60);

struct CurrentFile {
	date: String,
	file: File,
}

struct LogState {
	root: PathBuf,
	current: Mutex<Option<CurrentFile>>,
	last_prune: Mutex<Option<Instant>>,
}

static STATE: OnceLock<LogState> = OnceLock::new();

/// Call once during app setup; the returned directory is also shown in Settings · About.
pub fn init(root: &Path) -> PathBuf {
	let logs = root.join("logs");
	if let Err(error) = fs::create_dir_all(&logs) {
		eprintln!("[skiff] log directory unavailable: {error}");
		return logs;
	}
	let _ = STATE.set(LogState {
		root: logs.clone(),
		current: Mutex::new(None),
		last_prune: Mutex::new(Some(Instant::now())),
	});
	prune(&logs, retention_days());
	logs
}

pub fn log_dir() -> Option<PathBuf> {
	STATE.get().map(|state| state.root.clone())
}

pub fn log(engine: &str, instance_id: &str, line: &str) {
	let Some(state) = STATE.get() else { return; };
	let now = Local::now();
	let date = now.format("%Y-%m-%d").to_string();
	let Ok(mut current) = state.current.lock() else { return; };
	if current.as_ref().map(|entry| entry.date.as_str() != date).unwrap_or(true) {
		let path = state.root.join(format!("{date}.log"));
		match OpenOptions::new().create(true).append(true).open(&path) {
			Ok(file) => *current = Some(CurrentFile { date, file }),
			Err(error) => { eprintln!("[skiff] log file unavailable: {error}"); return; }
		}
	}
	if let Some(entry) = current.as_mut() {
		let stamp = now.format("%H:%M:%S%.3f");
		let id: String = instance_id.chars().take(24).collect();
		// Flush every line: a helper crash can end the process seconds later.
		let _ = writeln!(entry.file, "{stamp} [{engine}] [{id}] {}", redact(line));
		let _ = entry.file.flush();
	}
	maybe_prune(state);
}

fn maybe_prune(state: &LogState) {
	let Ok(mut last) = state.last_prune.lock() else { return; };
	if last.map(|at| at.elapsed() < PRUNE_INTERVAL).unwrap_or(false) { return; }
	prune(&state.root, retention_days());
	*last = Some(Instant::now());
}

fn retention_days() -> i64 {
	std::env::var("SKIFF_LOG_RETENTION_DAYS")
		.ok()
		.and_then(|value| value.parse::<i64>().ok())
		.filter(|days| *days > 0)
		.unwrap_or(RETENTION_DAYS)
		.clamp(1, 3650)
}

fn prune(root: &Path, days: i64) {
	let cutoff = Local::now().date_naive() - chrono::Duration::days(days);
	let Ok(entries) = fs::read_dir(root) else { return; };
	for entry in entries.flatten() {
		let path = entry.path();
		if !path.is_file() || path.extension().and_then(|ext| ext.to_str()) != Some("log") { continue; }
		let Some(stem) = path.file_stem().and_then(|stem| stem.to_str()) else { continue; };
		let Ok(date) = NaiveDate::parse_from_str(stem, "%Y-%m-%d") else { continue; };
		if date < cutoff { let _ = fs::remove_file(path); }
	}
}

fn is_secret(token: &str) -> bool {
	let lower = token.to_ascii_lowercase();
	if lower.starts_with("sk-") || lower.starts_with("ghp_") || lower.starts_with("github_pat_") { return true; }
	if lower.starts_with("eyj") && token.len() > 20 { return true; }
	const KEYS: [&str; 5] = ["api_key", "api-key", "token", "password", "secret"];
	if KEYS.iter().any(|key| lower.contains(&format!("{key}=")) || lower.contains(&format!("{key}:"))) { return true; }
	token.len() >= 40 && token.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '/' | '=' | '_' | '-'))
}

/// Mask credentials without mangling stack frames (which need their whitespace).
fn redact(line: &str) -> String {
	let mut out = String::with_capacity(line.len());
	let mut token = String::new();
	let mut mask_remaining = 0usize;
	for ch in line.chars() {
		if ch.is_whitespace() {
			if !token.is_empty() {
				let lower = token.to_ascii_lowercase();
				if mask_remaining > 0 || is_secret(&token) { out.push_str("[已脱敏]"); } else { out.push_str(&token); }
				if mask_remaining > 0 { mask_remaining -= 1; }
				if lower == "bearer" { mask_remaining = 1; }
				else if lower == "authorization:" { mask_remaining = 2; }
				else if is_secret(&token) && (lower.ends_with(':') || lower.ends_with('=')) { mask_remaining = 1; }
				token.clear();
			}
			out.push(ch);
		} else {
			token.push(ch);
		}
	}
	if !token.is_empty() {
		if mask_remaining > 0 || is_secret(&token) { out.push_str("[已脱敏]"); } else { out.push_str(&token); }
	}
	out
}

#[cfg(test)]
mod tests {
	use super::*;
	use std::time::{SystemTime, UNIX_EPOCH};

	#[test]
	fn redacts_credentials_but_keeps_stack_frames() {
		assert_eq!(redact("Bearer sk-ant-0123456789abcdef"), "Bearer [已脱敏]");
		assert_eq!(redact("Authorization: Bearer opaque-value"), "Authorization: [已脱敏] [已脱敏]");
		assert_eq!(redact("api_key=secret-value ok"), "[已脱敏] ok");
		let frame = "    at query (file:///C:/app/sdk.mjs:12:3)";
		assert_eq!(redact(frame), frame);
	}

	#[test]
	fn prunes_only_logs_older_than_retention() {
		let unique = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
		let root = std::env::temp_dir().join(format!("skiff-log-test-{unique}"));
		fs::create_dir_all(&root).unwrap();
		let cutoff = Local::now().date_naive() - chrono::Duration::days(RETENTION_DAYS);
		let old = (cutoff - chrono::Duration::days(1)).format("%Y-%m-%d.log").to_string();
		let edge = cutoff.format("%Y-%m-%d.log").to_string();
		let today = Local::now().format("%Y-%m-%d.log").to_string();
		for name in [&old, &edge, &today, &"notes.txt".to_string()] { fs::write(root.join(name), "x").unwrap(); }
		prune(&root, RETENTION_DAYS);
		assert!(!root.join(old).exists());
		assert!(root.join(edge).exists());
		assert!(root.join(today).exists());
		assert!(root.join("notes.txt").exists());
		fs::remove_dir_all(&root).unwrap();
	}
}
