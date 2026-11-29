//! Codex owns configuration, authentication, tools and transcripts.
use std::{io::BufRead, process::{Command, Stdio}, sync::{Arc, Mutex}, time::{Duration, Instant}};
use tauri::{Emitter, State};
use crate::{AppState, Proc};
static START_LOCK: Mutex<()> = Mutex::new(());

fn command(explicit: Option<&str>) -> Result<Command, String> {
	let requested = explicit.filter(|s| !s.trim().is_empty()).map(str::to_owned)
		.or_else(|| std::env::var("SKIFF_CODEX_PATH").ok());
	let path = match requested {
		Some(value) => { let path = std::path::PathBuf::from(&value); if path.is_file() { Some(path) } else { crate::find_on_path(&value) } },
		None => crate::find_on_path("codex"),
	}.ok_or("未找到 Codex CLI，请安装后在设置中指定路径")?;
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
pub async fn codex_status(codex_path: Option<String>) -> Result<String, String> {
	tauri::async_runtime::spawn_blocking(move || {
		let mut child = command(codex_path.as_deref())?.arg("--version").spawn().map_err(|_| "无法启动 Codex CLI")?;
		let deadline = Instant::now() + Duration::from_secs(10);
		loop {
			if child.try_wait().map_err(|_| "无法检查 Codex 进程")?.is_some() { break; }
			if Instant::now() >= deadline { let _ = child.kill(); let _ = child.wait(); return Err("Codex 版本检测超时".into()); }
			std::thread::sleep(Duration::from_millis(25));
		}
		let output = child.wait_with_output().map_err(|_| "无法读取 Codex 版本")?;
		if !output.status.success() { return Err("Codex 版本检测失败，请检查路径".into()); }
		let version = String::from_utf8_lossy(&output.stdout).trim().to_string();
		if !version.starts_with("codex") { return Err("所选程序不是 Codex CLI".into()); }
		Ok(version)
	}).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn codex_start(app: tauri::AppHandle, state: State<'_, AppState>, instance_id: String, chat_id: Option<String>, cwd: String, codex_path: Option<String>) -> Result<(), String> {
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
		let mut child = command(codex_path.as_deref())?.args(["app-server", "--listen", "stdio://"]).current_dir(cwd).spawn().map_err(|_| "无法启动 Codex CLI，请检查安装与配置")?;
		let stdin = Arc::new(Mutex::new(child.stdin.take().ok_or("Codex stdin 不可用")?));
		let stdout = child.stdout.take().ok_or("Codex stdout 不可用")?;
		let stderr = child.stderr.take().ok_or("Codex stderr 不可用")?;
		let event = format!("rpc://{instance_id}");
		std::thread::spawn(move || {
			for line in std::io::BufReader::new(stdout).lines() {
				match line { Ok(line) => { let _ = app.emit(&event, line); }, Err(_) => break }
			}
			let _ = app.emit(&event, "{\"type\":\"bridge_exit\",\"message\":\"Codex 连接已断开，请重新连接。\"}");
		});
		// Drain diagnostics without exposing config/auth values to the UI or logs.
		std::thread::spawn(move || { for line in std::io::BufReader::new(stderr).lines() { if line.is_err() { break; } } });
		let previous = sessions.lock().map_err(|_| "进程锁不可用")?.insert(instance_id, Proc { child: Mutex::new(child), stdin, browser_lease: None, codex_chat_id: chat_id });
		if let Some(previous) = previous { crate::terminate_process(previous)?; }
		Ok(())
	}).await.map_err(|e| e.to_string())?
}
