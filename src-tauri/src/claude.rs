//! The SDK helper owns Claude's protocol. Credentials stay in the CLI's configuration.
use std::{io::BufRead, path::PathBuf, process::{Command, Stdio}, sync::{Arc, Mutex}};
use tauri::{Emitter, Manager, State};
use crate::{AppState, Proc};
static START_LOCK: Mutex<()> = Mutex::new(());

pub(crate) fn executable(explicit: Option<&str>) -> Result<PathBuf, String> {
	let path = crate::harness::resolve_path(crate::harness::HarnessKind::Claude, explicit)?;
	#[cfg(windows)]
	if matches!(path.extension().and_then(|s| s.to_str()).unwrap_or("").to_ascii_lowercase().as_str(), "cmd" | "ps1" | "bat") {
		// Current npm Claude packages are wrappers around a native exe, not Node scripts.
		let native = path.parent().ok_or("Claude 程序目录无效")?.join("node_modules/@anthropic-ai/claude-code/bin/claude.exe");
		if native.is_file() { return Ok(native); }
		return Err("无法解析 Claude 启动器，请选择 Claude 原生 exe".into());
	}
	Ok(path)
}

#[tauri::command]
pub async fn claude_start(app: tauri::AppHandle, state: State<'_, AppState>, instance_id: String, chat_id: String, cwd: String, claude_path: Option<String>) -> std::result::Result<String, crate::product_error::ProductError> {
	let result: Result<String, String> = async {
	let sessions = Arc::clone(&state.sessions);
	tauri::async_runtime::spawn_blocking(move || {
		let _start = START_LOCK.lock().map_err(|_| "Claude 启动锁不可用")?;
		if !std::path::Path::new(&cwd).is_dir() { return Err("项目目录不存在".into()); }
		let cli = executable(claude_path.as_deref())?;
		let previous: Vec<String> = sessions.lock().map_err(|_| "进程锁不可用")?.iter().filter(|(_, proc)| proc.claude_chat_id.as_ref() == Some(&chat_id)).map(|(id, _)| id.clone()).collect();
		for id in previous { crate::stop_session(&sessions, &id)?; }
		crate::stop_session(&sessions, &instance_id)?;
		let root = crate::harness::plain_path(if cfg!(debug_assertions) { PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("claude-runtime") } else { app.path().resource_dir().map_err(|_| "无法定位 Claude 运行时")?.join("claude-runtime") });
		let node = root.join(if cfg!(windows) { "node.exe" } else { "node" });
		if !node.is_file() || !root.join("helper.mjs").is_file() { return Err("缺少 Claude SDK 运行时，请运行 npm run prepare:claude 或重新安装 Skiff".into()); }
		let mut command = Command::new(node);
		command.arg(root.join("helper.mjs")).current_dir(&cwd).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
		#[cfg(windows)] { use std::os::windows::process::CommandExt; command.creation_flags(0x08000000); }
		let mut child = command.spawn().map_err(|_| "无法启动 Claude SDK helper")?;
		let stdin = Arc::new(Mutex::new(child.stdin.take().ok_or("Claude stdin 不可用")?));
		let stdout = child.stdout.take().ok_or("Claude stdout 不可用")?;
		let stderr = child.stderr.take().ok_or("Claude stderr 不可用")?;
		let event = format!("rpc://{instance_id}");
		// The helper's stderr holds the only record of why it died (a Node crash
		// report ends with a bare version footer), so keep the tail and surface the
		// error line — not the last line — in the disconnect message.
		let stderr_log: Arc<Mutex<Vec<String>>> = Arc::default();
		let app_out = app.clone();
		let tail = Arc::clone(&stderr_log);
		std::thread::spawn(move || {
			for line in std::io::BufReader::new(stdout).lines() { match line { Ok(line) => { let _ = app_out.emit(&event, line); }, Err(_) => break } }
			let reason = tail.lock().ok().and_then(|log| {
				log.iter().find(|line| line.to_ascii_lowercase().contains("error"))
					.or_else(|| log.iter().rev().find(|line| !line.trim().is_empty() && !line.contains("Node.js v")))
					.map(|line| line.trim().chars().take(200).collect::<String>())
			}).unwrap_or_default();
			let message = if reason.is_empty() { "Claude 连接已断开，请重新连接。".to_string() } else { format!("Claude 连接已断开（{reason}），请重新连接。") };
			let _ = app_out.emit(&event, serde_json::json!({ "method": "disconnected", "params": { "message": message } }).to_string());
		});
		// The SDK/CLI writes its real failure reason (auth, endpoint, config) to stderr.
		// Mirror pi's rpc-stderr surface so a disconnect followed by a failed reconnect is diagnosable.
		let app_err = app.clone();
		let id_err = instance_id.clone();
		std::thread::spawn(move || {
			for line in std::io::BufReader::new(stderr).lines().flatten() {
				if let Ok(mut log) = stderr_log.lock() { log.push(line.clone()); let excess = log.len().saturating_sub(40); log.drain(0..excess); }
				crate::engine_log::log("claude", &id_err, &line);
				let _ = app_err.emit(&format!("rpc-stderr://{id_err}"), line);
			}
		});
		sessions.lock().map_err(|_| "进程锁不可用")?.insert(instance_id, Proc { child: Mutex::new(child), stdin, browser_lease: None, codex_chat_id: None, codex_usage: None, claude_chat_id: Some(chat_id) });
		Ok(cli.to_string_lossy().to_string())
	}).await.map_err(|_| "Claude 启动失败")?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}
