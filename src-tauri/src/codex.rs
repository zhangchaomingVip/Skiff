//! Codex owns configuration, authentication, tools and transcripts.
use std::{io::BufRead, process::{Command, Stdio}, sync::{Arc, Mutex}};
use tauri::{Emitter, State};
use crate::{AppState, Proc};
static START_LOCK: Mutex<()> = Mutex::new(());

pub(crate) fn command(explicit: Option<&str>) -> Result<Command, String> {
	let path = crate::harness::resolve_path(crate::harness::HarnessKind::Codex, explicit)?;
	#[cfg(windows)]
	let mut cmd = match path.extension().and_then(|v| v.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
		"cmd" | "bat" => {
			let (program, args) = crate::unwrap_node_shim(&path).ok_or("无法解析 Codex 启动器，请指定 codex.exe 或 npm 的 codex.cmd")?;
			let mut command = Command::new(program); command.args(args); command
		},
		"ps1" => return Err("请选择 codex.exe 或 npm 的 codex.cmd".into()),
		_ => Command::new(path),
	};
	#[cfg(not(windows))]
	let mut cmd = Command::new(path);
	#[cfg(windows)] { use std::os::windows::process::CommandExt; cmd.creation_flags(0x08000000); }
	cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
	Ok(cmd)
}

#[tauri::command]
pub async fn codex_status(codex_path: Option<String>) -> std::result::Result<String, crate::product_error::ProductError> {
	let result: Result<String, String> = async {
	let status = crate::harness::harness_status(crate::harness::HarnessKind::Codex, codex_path).await?;
	Ok(status.version)

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
pub async fn codex_start(app: tauri::AppHandle, state: State<'_, AppState>, instance_id: String, chat_id: Option<String>, cwd: String, codex_path: Option<String>) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = async {
	let sessions = Arc::clone(&state.sessions);
	tauri::async_runtime::spawn_blocking(move || {
		let _start = START_LOCK.lock().map_err(|_| "启动锁不可用")?;
		if !std::path::Path::new(&cwd).is_dir() { return Err("项目目录不存在或不是文件夹".into()); }
		// WebView reload can skip JS teardown. Retire this chat's previous writer
		// before resuming its transcript; never terminate other Codex clients.
		if let Some(chat) = &chat_id {
			let previous_ids: Vec<String> = sessions.lock().map_err(|_| "进程锁不可用")?.iter().filter(|(_, proc)| proc.codex_chat_id.as_ref() == Some(chat)).map(|(id, _)| id.clone()).collect();
			for id in previous_ids { crate::stop_session(&sessions, &id)?; }
		}
		crate::stop_session(&sessions, &instance_id)?;
		let usage = chat_id.as_ref().map(|chat| crate::codex_usage::data_dir(&app).map(|root| Arc::new(Mutex::new(crate::codex_usage::Tracker::new(root, chat.clone()))))).transpose()?;
		let mut child = command(codex_path.as_deref())?.args(["app-server", "--listen", "stdio://"]).current_dir(cwd).spawn().map_err(|_| "无法启动 Codex CLI，请检查安装与配置")?;
		let stdin = Arc::new(Mutex::new(child.stdin.take().ok_or("Codex stdin 不可用")?));
		let stdout = child.stdout.take().ok_or("Codex stdout 不可用")?;
		let stderr = child.stderr.take().ok_or("Codex stderr 不可用")?;
		let event = format!("rpc://{instance_id}");
		let reader_usage = usage.clone();
		std::thread::spawn(move || {
			let warning = || { let _ = app.emit(&event, serde_json::json!({ "method": "skiff/usageError", "params": { "message": crate::codex_usage::SAVE_ERROR } }).to_string()); };
			for line in std::io::BufReader::new(stdout).lines() {
				match line { Ok(line) => {
					if let Some(usage) = &reader_usage {
						if let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) {
							if usage.lock().map_err(|_| ()).and_then(|mut tracker| tracker.received(&value).map_err(|_| ())).is_err() { warning(); }
						}
					}
					let _ = app.emit(&event, line);
				}, Err(_) => break }
			}
			if let Some(usage) = &reader_usage {
				if usage.lock().map_err(|_| ()).and_then(|mut tracker| tracker.disconnected().map_err(|_| ())).is_err() { warning(); }
			}
			let _ = app.emit(&event, "{\"type\":\"bridge_exit\",\"message\":\"Codex 连接已断开，请重新连接。\"}");
		});
		// Drain diagnostics without exposing config/auth values to the UI or logs.
		std::thread::spawn(move || { for line in std::io::BufReader::new(stderr).lines() { if line.is_err() { break; } } });
		let previous = sessions.lock().map_err(|_| "进程锁不可用")?.insert(instance_id, Proc { child: Mutex::new(child), stdin, browser_lease: None, codex_chat_id: chat_id, codex_usage: usage, claude_chat_id: None });
		if let Some(previous) = previous { crate::terminate_process(previous)?; }
		Ok(())
	}).await.map_err(|e| e.to_string())?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}
