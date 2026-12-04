use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, State};

mod product_error;
mod crypto;
mod engine_log;
mod codex;
mod claude;
mod codex_usage;
mod harness;
mod agent_docs;
mod provider_config;
mod providers;
mod search;
mod history;
mod statistics;
mod settings_metadata;
mod project_workbench;
mod browser;
mod generation;
mod service_connection;
mod video_generation;
mod design_assets;

/// One spawned engine process. `child` is kept only so we can kill it
/// on stop; `stdin` is shared with the reader threads so we can write lines.
struct Proc {
	codex_chat_id: Option<String>,
	claude_chat_id: Option<String>,
	codex_usage: Option<Arc<Mutex<codex_usage::Tracker>>>,
	child: Mutex<Child>,
	stdin: Arc<Mutex<ChildStdin>>,
	browser_lease: Option<browser::AgentLease>,
}

#[derive(Default)]
struct AppState {
	sessions: Arc<Mutex<HashMap<String, Proc>>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RpcStartOptions {
	instance_id: Option<String>,
	chat_id: Option<String>,
	pi_path: Option<String>,
	cwd: Option<String>,
	env: Option<HashMap<String, String>>,
}

/// Locate the `pi` launcher. Returns the program to run plus any prefix
/// arguments needed on this platform. On Windows the npm shim is a `.cmd`
/// file, which `CreateProcess` cannot execute directly, so we route it
/// through Node when possible, otherwise `cmd /C`.
fn resolve_pi(explicit: Option<&str>) -> Result<(String, Vec<String>), String> {
	let path = harness::resolve_path(harness::HarnessKind::Pi, explicit)?;

	#[cfg(windows)]
	{
		// The npm `pi` shim is a `.cmd` that runs `node <cli.js> %*`. Spawning
		// that node script directly keeps argv byte-exact; routing through
		// `cmd /C` instead hands every argument to cmd's parser, which treats
		// newlines (and several punctuation characters) as control characters
		// and can truncate the command line. Unwrap the shim first, and only
		// fall back to `cmd /C` when that is not possible.
		if let Some(launch) = unwrap_node_shim(&path) {
			return Ok(launch);
		}
		let ext = path
			.extension()
			.and_then(|e| e.to_str())
			.unwrap_or("")
			.to_ascii_lowercase();
		if ext == "cmd" || ext == "bat" {
			return Ok((
				"cmd".to_string(),
				vec!["/C".to_string(), path.to_string_lossy().to_string()],
			));
		}
		if ext == "ps1" { return Err("请选择 pi.exe 或 npm 的 pi.cmd".into()); }
	}

	Ok((path.to_string_lossy().to_string(), Vec::new()))
}

/// Unwraps an npm-generated `.cmd`/`.bat` shim into `(node, [cli.js])`.
///
/// The generated shim ends with `"<dir>\node_modules\...\cli.js" %*`; the script
/// argument is the last quoted path under `node_modules`. Returns `None` when the
/// file is not an npm shim or the referenced script no longer exists, so callers
/// keep their `cmd /C` fallback.
#[cfg(windows)]
fn unwrap_node_shim(shim: &std::path::Path) -> Option<(String, Vec<String>)> {
	let text = std::fs::read_to_string(shim).ok()?;
	let dir = shim.parent()?.to_string_lossy().to_string();
	let dir_with_sep = format!("{}\\", dir.trim_end_matches('\\'));

	let mut script: Option<String> = None;
	let bytes = text.as_bytes();
	let mut index = 0;
	while index < bytes.len() {
		if bytes[index] == b'"' {
			index += 1;
			let start = index;
			while index < bytes.len() && bytes[index] != b'"' {
				index += 1;
			}
			if index < bytes.len() && index > start {
				let candidate = &text[start..index];
				let lower = candidate.to_ascii_lowercase();
				let is_node_script = candidate.contains("node_modules")
					&& (lower.ends_with(".js") || lower.ends_with(".mjs") || lower.ends_with(".cjs"));
				if is_node_script {
					script = Some(candidate.replace("%dp0%", &dir_with_sep));
				}
			}
			index += 1;
		} else {
			index += 1;
		}
	}

	let script = script?;
	let script_path = PathBuf::from(&script);
	if !script_path.is_file() {
		return None;
	}

	// npm may ship its own node.exe next to the shim; prefer it, else resolve
	// `node` from PATH, which is how the shim itself would have launched it.
	let bundled_node = std::path::Path::new(&dir).join("node.exe");
	let program = if bundled_node.is_file() {
		bundled_node.to_string_lossy().to_string()
	} else {
		"node".to_string()
	};
	Some((program, vec![script_path.to_string_lossy().to_string()]))
}

/// Search PATH (honouring `PATHEXT` on Windows) plus the npm global bin dir
/// and pi's own bin dir for an executable named `name`.
fn find_on_path(name: &str) -> Option<PathBuf> {
	let path_var = std::env::var_os("PATH")?;

	#[cfg(windows)]
	let exts: Vec<String> = std::env::var("PATHEXT")
		.unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string())
		.split(';')
		.filter(|s| !s.is_empty())
		.map(|s| s.to_ascii_lowercase())
		.collect();
	#[cfg(not(windows))]
	let exts: Vec<String> = vec![String::new()];

	let mut dirs: Vec<PathBuf> = std::env::split_paths(&path_var).collect();
	if let Some(appdata) = std::env::var_os("APPDATA") {
		dirs.push(PathBuf::from(appdata).join("npm"));
	}
	if let Some(home) = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE")) {
		dirs.push(PathBuf::from(home).join(".pi").join("agent").join("bin"));
	}

	for dir in dirs {
		if !cfg!(windows) || std::path::Path::new(name).extension().is_some() {
			let candidate = dir.join(name);
			if candidate.is_file() { return Some(candidate); }
		}
		for ext in &exts {
			let candidate = dir.join(format!("{name}{ext}"));
			if candidate.is_file() {
				return Some(candidate);
			}
		}
	}
	None
}

#[tauri::command]
async fn rpc_start(app: AppHandle, state: State<'_, AppState>, options: RpcStartOptions) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = async {
	let sessions = Arc::clone(&state.sessions);
	tauri::async_runtime::spawn_blocking(move || start_session(app, &sessions, options))
		.await.map_err(|e| e.to_string())?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

fn start_session(app: AppHandle, sessions: &Mutex<HashMap<String, Proc>>, options: RpcStartOptions) -> Result<(), String> {
	let instance_id = options.instance_id.unwrap_or_else(|| "main".to_string());
	if let Some(cwd) = &options.cwd {
		if !PathBuf::from(cwd).is_dir() {
			return Err("项目目录不存在或不是文件夹".to_string());
		}
	}

	// Replace any existing session for this id. Dev reloads / StrictMode
	// remounts would otherwise orphan the previous `pi` process tree.
	stop_session(sessions, &instance_id)?;

	let (program, prefix_args) = resolve_pi(options.pi_path.as_deref())?;
	eprintln!("[skiff] rpc_start instance={instance_id} program={program} script={:?} cwd={:?}", prefix_args, options.cwd);

	let mut cmd = Command::new(&program);
	#[cfg(windows)]
	{
		use std::os::windows::process::CommandExt;
		cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
	}
	for arg in &prefix_args {
		cmd.arg(arg);
	}
	cmd.arg("--mode").arg("rpc");
	if let Some(cwd) = &options.cwd {
		cmd.current_dir(cwd);
	}
	if let Some(env) = &options.env {
		for (k, v) in env {
			cmd.env(k, v);
		}
	}
	// Skiff owns the documentation the prompt points at, so the prompt never names the
	// engine's own install directory. Installed before spawning; the prompt extension
	// reads the path from SKIFF_AGENT_DOCS and leaves pi's section alone without it.
	match app.path().app_data_dir().map_err(|error| error.to_string()).and_then(|root| agent_docs::ensure(&root)) {
		Ok(docs) => { cmd.env("SKIFF_AGENT_DOCS", &docs); }
		Err(error) => eprintln!("[skiff] agent docs unavailable: {error}"),
	}
	// Credentials belong to this pi process, never to a model-visible prompt or inherited stale runtime.
	cmd.env_remove("SKIFF_BROWSER_RUNTIME");
	let mut browser_lease = None;
	if let Some(dir) = get_pi_agent_dir() {
		provider_config::prepare_runtime(&dir, &mut cmd)?;
		// Explicit loading scopes prompt customization to Skiff, including
		// sessions using unmanaged providers with no configured family routes.
		let extension = dir.join("skiff-system-prompt.js");
		let source = include_str!("pi_extensions/system_prompt.js");
		if std::fs::read_to_string(&extension).ok().as_deref() != Some(source) {
			std::fs::write(&extension, source).map_err(|_| "无法安装 Skiff 提示词扩展")?;
		}
		cmd.arg("--extension").arg(extension);
		if let Some(chat_id) = options.chat_id {
			let prepared = tauri::async_runtime::block_on(app.state::<browser::BrowserState>().prepare_agent(&app, chat_id));
			match prepared {
				Ok(Some(lease)) => {
					let extension = dir.join("skiff-agent-browser.js");
					let source = include_str!("pi_extensions/agent_browser.js");
					let written = std::fs::read_to_string(&extension).ok().as_deref() == Some(source) || std::fs::write(&extension, source).is_ok();
					if written { cmd.arg("--extension").arg(extension); lease.configure(&mut cmd); browser_lease = Some(lease); }
					else { eprintln!("[skiff] browser extension unavailable: cannot write extension"); }
				}
				Ok(None) => {},
				Err(error) => eprintln!("[skiff] browser extension unavailable: {error}"),
			}
		}
		// Install the lookup extension up front so a new install only needs an
		// API key; a failure here must not stop the session from starting.
		if let Err(error) = search::ensure_extension() {
			eprintln!("[skiff] web search extension unavailable: {error}");
		}
	}
	cmd.stdin(Stdio::piped())
		.stdout(Stdio::piped())
		.stderr(Stdio::piped());

	let mut child = cmd
		.spawn()
		.map_err(|e| format!("failed to spawn `{program}`: {e}"))?;
	let stdin = Arc::new(Mutex::new(
		child.stdin.take().ok_or_else(|| "child has no stdin".to_string())?,
	));
	let stdout = child.stdout.take().ok_or_else(|| "child has no stdout".to_string())?;
	let stderr = child.stderr.take().ok_or_else(|| "child has no stderr".to_string())?;

	// stdout -> `rpc://<id>` events
	let app_out = app.clone();
	let id_out = instance_id.clone();
	let metadata_dir = get_pi_agent_dir();
	let browser_observer = browser_lease.clone();
	std::thread::spawn(move || {
		let reader = std::io::BufReader::new(stdout);
		let mut seen_responses = std::collections::HashSet::new();
		for line in reader.lines().flatten() {
			if let (Some(dir), Ok(event)) = (&metadata_dir, serde_json::from_str::<serde_json::Value>(&line)) {
				if event["type"] == "message_end" && event["message"]["role"] == "assistant" {
					if let Ok(_guard) = providers::CONFIG_LOCK.lock() {
						if let Ok(config) = provider_config::load_plain(dir) {
							if settings_metadata::record_response(dir, &config, &event, &mut seen_responses) { let _ = app_out.emit("settings-metadata-changed", ()); }
						}
					}
				}
			}
			let _ = app_out.emit(&format!("rpc://{id_out}"), line);
		}
		let _ = app_out.emit(&format!("rpc://{id_out}"), serde_json::json!({
			"type": "bridge_exit",
			"message": "与后台引擎的连接已断开，请重新连接。若反复出现，请在「设置 · 关于」中复制引擎数据路径后反馈。"
		}).to_string());
		drop(browser_observer);
	});

	// stderr -> `rpc-stderr://<id>` events (surfaced for debugging)
	let app_err = app.clone();
	let id_err = instance_id.clone();
	std::thread::spawn(move || {
		let reader = std::io::BufReader::new(stderr);
		for line in reader.lines().flatten() {
			engine_log::log("pi", &id_err, &line);
			let _ = app_err.emit(&format!("rpc-stderr://{id_err}"), line);
		}
	});

	let previous = sessions
		.lock()
		.map_err(|_| "session lock poisoned".to_string())?
		.insert(instance_id, Proc { child: Mutex::new(child), stdin, browser_lease, codex_chat_id: None, codex_usage: None, claude_chat_id: None });
	if let Some(previous) = previous { terminate_process(previous)?; }

	Ok(())
}

#[tauri::command]
async fn rpc_send(state: State<'_, AppState>, instance_id: String, message: String) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = async {
	let sessions = Arc::clone(&state.sessions);
	tauri::async_runtime::spawn_blocking(move || send_message(&sessions, &instance_id, &message))
		.await.map_err(|e| e.to_string())?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

fn session_stdin(sessions: &Mutex<HashMap<String, Proc>>, instance_id: &str) -> Result<Arc<Mutex<ChildStdin>>, String> {
	let guard = sessions
		.lock()
		.map_err(|_| "session lock poisoned".to_string())?;
	let proc = guard.get(instance_id).ok_or_else(|| "no such session".to_string())?;
	Ok(Arc::clone(&proc.stdin))
}

fn send_message(sessions: &Mutex<HashMap<String, Proc>>, instance_id: &str, message: &str) -> Result<(), String> {
	// A slow pipe write must not lock out stop or other conversations.
	let input = session_stdin(sessions, instance_id)?;
	let mut stdin = input.lock().map_err(|_| "stdin lock poisoned".to_string())?;
	let usage = sessions.lock().map_err(|_| "session lock poisoned")?.get(instance_id).and_then(|proc| proc.codex_usage.clone());
	if let Some(usage) = usage {
		if let Ok(value) = serde_json::from_str::<serde_json::Value>(message) {
			usage.lock().map_err(|_| "usage lock poisoned")?.sent(&value);
		}
	}
	stdin
		.write_all(message.as_bytes())
		.map_err(|e| e.to_string())?;
	stdin.write_all(b"\n").map_err(|e| e.to_string())?;
	stdin.flush().map_err(|e| e.to_string())?;
	Ok(())
}

#[tauri::command]
async fn rpc_stop(state: State<'_, AppState>, instance_id: String) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = async {
	let sessions = Arc::clone(&state.sessions);
	tauri::async_runtime::spawn_blocking(move || stop_session(&sessions, &instance_id))
		.await.map_err(|e| e.to_string())?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

fn stop_session(sessions: &Mutex<HashMap<String, Proc>>, instance_id: &str) -> Result<(), String> {
	let proc = sessions
		.lock()
		.map_err(|_| "session lock poisoned".to_string())?
		.remove(instance_id);
	if let Some(proc) = proc { terminate_process(proc)?; }
	Ok(())
}

fn terminate_process(proc: Proc) -> Result<(), String> {
	if let Some(lease) = &proc.browser_lease { lease.revoke(); }
	let mut child = proc
		.child
		.lock()
		.map_err(|_| "child lock poisoned".to_string())?;
	#[cfg(windows)]
	{
		// Kill the whole tree: `pi` may be a `cmd /C` wrapper around node.
		let pid = child.id().to_string();
		let mut kill = Command::new("taskkill");
		use std::os::windows::process::CommandExt;
		kill.creation_flags(0x08000000);
		let _ = kill.args(["/F", "/T", "/PID", &pid]).output();
	}
	let _ = child.kill();
	let _ = child.wait();
	Ok(())
}

#[derive(serde::Serialize)]
struct ProjectDirectory {
	name: String,
	path: String,
}

#[tauri::command]
fn validate_project_directory(path: String) -> std::result::Result<ProjectDirectory, crate::product_error::ProductError> {
	let result: Result<ProjectDirectory, String> = (|| {
	let directory = PathBuf::from(path.trim());
	if !directory.is_absolute() || !directory.is_dir() {
		return Err("请输入存在的文件夹的绝对路径".to_string());
	}
	let canonical = std::fs::canonicalize(directory).map_err(|e| e.to_string())?;
	let mut path = canonical.to_string_lossy().to_string();
	#[cfg(windows)]
	{
		if let Some(unc) = path.strip_prefix("\\\\?\\UNC\\") {
			path = format!("\\\\{unc}");
		} else if let Some(local) = path.strip_prefix("\\\\?\\") {
			path = local.to_string();
		}
	}
	Ok(ProjectDirectory {
		name: canonical.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| path.clone()),
		path,
	})

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
fn get_workspace_directory() -> std::result::Result<ProjectDirectory, crate::product_error::ProductError> {
	let result: Result<ProjectDirectory, String> = (|| {
	let mut directory = std::env::current_dir().map_err(|e| e.to_string())?;
	if directory.file_name().is_some_and(|n| n == "src-tauri") && directory.join("tauri.conf.json").is_file() {
		directory.pop();
	}
	validate_project_directory(directory.to_string_lossy().to_string()).map_err(String::from)

		})();
	result.map_err(crate::product_error::ProductError::from)
}

// --- auth.json reader (mirrors pi-desktop) ---------------------------------

#[derive(serde::Serialize)]
struct ProviderStatus {
	provider: String,
	source: String,
	kind: String,
}

#[derive(serde::Serialize)]
struct AuthStatus {
	agent_dir: Option<String>,
	auth_file: Option<String>,
	auth_file_exists: bool,
	configured_providers: Vec<ProviderStatus>,
}

/// `~/.pi/agent` on every platform (HOME on *nix, USERPROFILE on Windows).
fn get_pi_agent_dir() -> Option<PathBuf> {
	#[cfg(windows)]
	let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"));
	#[cfg(not(windows))]
	let home = std::env::var_os("HOME");
	if let Some(path) = std::env::var_os("PI_CODING_AGENT_DIR") {
		let text = path.to_string_lossy();
		if text == "~" { return home.map(PathBuf::from); }
		if text.starts_with("~/") || text.starts_with("~\\") { return home.map(|home| PathBuf::from(home).join(&text[2..])); }
		return Some(PathBuf::from(path));
	}
	Some(PathBuf::from(home?).join(".pi").join("agent"))
}

#[tauri::command]
fn get_pi_auth_status() -> std::result::Result<AuthStatus, crate::product_error::ProductError> {
	let result: Result<AuthStatus, String> = (|| {
	let agent_dir = get_pi_agent_dir();
	let auth_path = agent_dir.as_ref().map(|d| d.join("auth.json"));
	let auth_file_exists = auth_path
		.as_ref()
		.map(|p| p.exists() && p.is_file())
		.unwrap_or(false);

	let mut configured_providers = Vec::new();
	if let Some(path) = &auth_path {
		if let Ok(content) = std::fs::read_to_string(path) {
			if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&content) {
				if let Some(map) = parsed.as_object() {
					for (provider, cred) in map {
						let kind = cred
							.get("type")
							.and_then(|v| v.as_str())
							.unwrap_or("unknown")
							.to_string();
						let source = if kind == "oauth" {
							"auth_file_oauth"
						} else {
							"auth_file_api_key"
						}
						.to_string();
						configured_providers.push(ProviderStatus {
							provider: provider.clone(),
							source,
							kind,
						});
					}
				}
			}
		}
	}
	configured_providers.sort_by(|a, b| a.provider.cmp(&b.provider));

	Ok(AuthStatus {
		agent_dir: agent_dir.map(|p| p.to_string_lossy().to_string()),
		auth_file: auth_path.map(|p| p.to_string_lossy().to_string()),
		auth_file_exists,
		configured_providers,
	})

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[derive(serde::Serialize)]
struct SystemPromptSection {
	name: String,
	text: String,
}

#[derive(serde::Serialize)]
struct SystemPromptSnapshot {
	content: String,
	sections: Vec<SystemPromptSection>,
}

struct SystemPromptPatch(Vec<(String, serde_json::Value)>);

impl<'de> Deserialize<'de> for SystemPromptPatch {
	fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
		struct OrderedSections;
		impl<'de> serde::de::Visitor<'de> for OrderedSections {
			type Value = SystemPromptPatch;

			fn expecting(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
				formatter.write_str("a map of system prompt sections")
			}

			fn visit_map<A: serde::de::MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
				// pi assembles sections in insertion order. Value's default map sorts keys.
				let mut sections = Vec::new();
				while let Some(entry) = map.next_entry()? { sections.push(entry); }
				Ok(SystemPromptPatch(sections))
			}
		}
		deserializer.deserialize_map(OrderedSections)
	}
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SystemPromptEntry {
	#[serde(rename = "type")]
	kind: Option<String>,
	id: Option<String>,
	parent_id: Option<String>,
	message: Option<SystemPromptMessage>,
}

#[derive(Deserialize)]
#[serde(tag = "role")]
enum SystemPromptMessage {
	#[serde(rename = "system")]
	System { content: Option<serde_json::Value>, sections: Option<SystemPromptPatch> },
	#[serde(other)]
	Other,
}

/// Read the newest system-prompt snapshot from a pi session file (`.jsonl`).
/// Replay pi's section patches along the latest persisted branch.
#[tauri::command]
async fn read_system_prompt(session_path: String) -> std::result::Result<SystemPromptSnapshot, crate::product_error::ProductError> {
	let result: Result<SystemPromptSnapshot, String> = async {
	tauri::async_runtime::spawn_blocking(move || read_system_prompt_snapshot(&session_path))
		.await.map_err(|_| "无法读取系统提示词快照".to_string())?

		}.await;
	result.map_err(crate::product_error::ProductError::from)
}

fn read_system_prompt_snapshot(session_path: &str) -> Result<SystemPromptSnapshot, String> {
	let text = std::fs::read_to_string(session_path).map_err(|e| format!("读取会话文件失败：{e}"))?;
	let entries: Vec<_> = text.lines().filter_map(|line| serde_json::from_str::<SystemPromptEntry>(line).ok())
		.filter(|entry| entry.kind.as_deref() != Some("session")).collect();
	let index: HashMap<_, _> = entries.iter().enumerate().filter_map(|(i, entry)| Some((entry.id.as_deref()?, i))).collect();
	let branch = if let Some(mut cursor) = entries.iter().rposition(|entry| entry.id.is_some()) {
		let mut branch = Vec::new();
		loop {
			let entry = &entries[cursor];
			branch.push(entry);
			let Some(&parent) = entry.parent_id.as_deref().and_then(|id| index.get(id)).filter(|&&parent| parent < cursor) else { break };
			cursor = parent;
		}
		branch.reverse();
		branch
	} else {
		entries.iter().collect()
	};
	let mut found = false;
	let mut content_parts = Vec::new();
	let mut sections: Vec<SystemPromptSection> = Vec::new();
	for entry in branch {
		let Some(SystemPromptMessage::System { content, sections: patch }) = &entry.message else { continue };
		let content = match content {
			Some(serde_json::Value::String(text)) => text.clone(),
			Some(serde_json::Value::Array(blocks)) => blocks.iter()
				.filter(|block| block.get("type").and_then(|kind| kind.as_str()) == Some("text"))
				.filter_map(|block| block.get("text").and_then(|text| text.as_str()))
				.collect::<Vec<_>>().join("\n"),
			_ => String::new(),
		};
		if !content.is_empty() { found = true; content_parts.push(content); }
		if let Some(SystemPromptPatch(patch)) = patch {
			found = true;
			for (name, value) in patch {
				let position = sections.iter().position(|section| &section.name == name);
				match (position, value) {
					(Some(i), serde_json::Value::Null) => { sections.remove(i); }
					(Some(i), serde_json::Value::String(text)) => sections[i].text.clone_from(text),
					(None, serde_json::Value::String(text)) => sections.push(SystemPromptSection { name: name.clone(), text: text.clone() }),
					_ => {}
				}
			}
		}
	}
	if !found { return Err("该会话还没有系统提示词快照".to_string()); }
	Ok(SystemPromptSnapshot { content: content_parts.join("\n\n"), sections })
}

/// Opens a http(s) link in the system browser, for vendor consoles linked
/// from the provider editor. Webview navigation would leave the app, so the
/// shell delegates to the OS instead.
#[tauri::command]
fn open_url(url: String) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	let trimmed = url.trim();
	if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
		return Err("仅支持 http/https 链接".to_string());
	}
	open::that(trimmed).map_err(|e| format!("打开链接失败：{e}"))

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[tauri::command]
fn get_log_dir() -> Option<String> {
	engine_log::log_dir().map(|dir| dir.to_string_lossy().into_owned())
}

/// Windows taskbar buttons use the window's big icon, while Tauri's `setIcon`
/// only sends `WM_SETICON(ICON_SMALL)` (title bar). Swap `ICON_BIG` ourselves so
/// the PITREE mark also updates on installed builds, which keep a fixed icon
/// resource for the taskbar.
#[tauri::command]
fn set_taskbar_icon(window: tauri::WebviewWindow, done: bool) -> std::result::Result<(), crate::product_error::ProductError> {
	let result: Result<(), String> = (|| {
	#[cfg(not(windows))]
	{
		let _ = (window, done);
		Ok(())
	}
	#[cfg(windows)]
	{
		use std::sync::OnceLock;
		use windows_sys::Win32::UI::WindowsAndMessaging::{CreateIconFromResourceEx, GetWindowTextW, SendMessageW, SetWindowTextW, HICON, ICON_BIG, ICON_SMALL, LR_DEFAULTCOLOR, WM_SETICON};

		fn create_icon(bytes: &[u8]) -> Option<HICON> {
			// Let Windows decode the PNG resource itself; building the DIB by
			// hand flips the artwork vertically on some DPI/scaling settings.
			let handle = unsafe { CreateIconFromResourceEx(bytes.as_ptr(), bytes.len() as u32, 1, 0x0003_0000, 128, 128, LR_DEFAULTCOLOR) };
			(!handle.is_null()).then_some(handle)
		}

		// Keep both HICONs alive for the process lifetime; Windows keeps using
		// the handle after WM_SETICON until it is replaced.
		static ICONS: OnceLock<(usize, usize)> = OnceLock::new();
		let (idle, completed) = ICONS.get_or_init(|| (
			create_icon(include_bytes!("../../public/app-icon.png")).map(|icon| icon as usize).unwrap_or(0),
			create_icon(include_bytes!("../../public/app-icon-done.png")).map(|icon| icon as usize).unwrap_or(0),
		));
		let handle = if done { *completed } else { *idle };
		if handle == 0 { return Err("无法创建任务栏图标".to_string()); }
		let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
		unsafe {
			SendMessageW(hwnd, WM_SETICON, ICON_BIG as usize, handle as isize);
			SendMessageW(hwnd, WM_SETICON, ICON_SMALL as usize, handle as isize);
			// Explorer caches the taskbar button image; a title change forces it
			// to re-read both icons instead of keeping the one from process start.
			let mut title = [0u16; 512];
			let length = GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32) as usize;
			if length > 0 { SetWindowTextW(hwnd, title.as_ptr()); }
		}
		Ok(())
	}

		})();
	result.map_err(crate::product_error::ProductError::from)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
	tauri::Builder::default()
		.manage(AppState::default())
		.manage(history::HistoryWorkspace::default())
		.manage(project_workbench::WorkbenchState::default())
		.manage(browser::BrowserState::default())
		.manage(generation::GenerationState::default())
		.manage(video_generation::VideoState::default())
		.setup(|app| {
			if let Ok(root) = app.path().app_data_dir() { engine_log::init(&root); }
			generation::setup(app.handle()).map_err(std::io::Error::other)?;
			Ok(())
		})
		// Native folder picker for the add-project dialog.
		.plugin(tauri_plugin_dialog::init())
		.invoke_handler(tauri::generate_handler![
			claude::claude_start,
			codex::codex_start, codex::codex_status,
			harness::harness_status, harness::harness_latest_version, harness::harness_upgrade,
			rpc_start,
			rpc_send,
			rpc_stop,
			open_url,
			get_log_dir,
			set_taskbar_icon,
			generation::get_image_generation_config, generation::save_image_generation_service, generation::delete_image_generation_service,
			generation::set_image_generation_concurrency,
			generation::list_image_generation_jobs, generation::start_image_generation, generation::cancel_image_generation,
			generation::reveal_image_generation_asset, generation::export_image_generation_asset,
			generation::set_image_generation_asset_removed, generation::set_image_generation_canvas,
			video_generation::get_video_generation_config, video_generation::save_video_generation_service, video_generation::delete_video_generation_service,
			video_generation::list_video_generation_jobs, video_generation::start_video_generation, video_generation::control_video_generation,
			video_generation::reveal_video_generation_asset, video_generation::export_video_generation_asset, video_generation::set_video_generation_canvas,
			design_assets::save_design_asset_to_project,
			design_assets::list_design_assets, design_assets::import_design_asset, design_assets::set_design_asset_removed, design_assets::set_design_asset_canvas,
			get_pi_auth_status,
			validate_project_directory,
			get_workspace_directory,
			read_system_prompt,
			browser::browser_dependencies, browser::browser_configure, browser::browser_set_enabled, browser::browser_start,
			browser::browser_status, browser::browser_find, browser::browser_connection, browser::browser_viewport, browser::browser_control, browser::browser_close,
			browser::browser_begin_control, browser::browser_complete_control, browser::browser_tab, browser::browser_navigate,
			browser::browser_retire_chat, browser::browser_restore_chat,
			project_workbench::list_project_directory, project_workbench::read_project_file,
			project_workbench::reveal_project_file,
			project_workbench::get_project_git_status, project_workbench::get_project_git_diff,
			project_workbench::history::get_project_git_history, project_workbench::history::get_project_git_commit,
			project_workbench::history::get_project_git_commit_diff,
			project_workbench::update::update_project_from_remote,
			project_workbench::commit_project_files, project_workbench::rollback_project_files,
			statistics::read_session_statistics,
			history::set_history_workspace, history::read_session_history, history::delete_session_file,
			provider_config::list_providers, provider_config::list_model_runtime,
			provider_config::save_relay, provider_config::delete_relay, provider_config::set_relay_enabled,
			provider_config::preview_relay_batch, provider_config::batch_relays, provider_config::test_settings_connection,
			settings_metadata::list_settings_metadata,
			provider_config::test_provider_connection, provider_config::cancel_provider_test, provider_config::discover_relay_models, provider_config::probe_relay_endpoint,
			provider_config::fetch_pricing_page, provider_config::extract_pricing_table,
		provider_config::generate_chat_title,
			provider_config::fetch_public_catalog, provider_config::set_usd_cny_rate,
			search::get_web_search_status, search::validate_web_search, search::save_web_search_key, search::set_web_search_provider, search::clear_web_search_key, search::install_web_search_extension
		])
		.on_window_event(|window, event| {
			if matches!(event, tauri::WindowEvent::Destroyed) {
				let sessions = Arc::clone(&window.state::<AppState>().sessions);
				// Finish shutdown before the application exits; a detached cleanup
				// thread could be terminated with its children still running.
				let ids = sessions.lock().map(|s| s.keys().cloned().collect::<Vec<_>>()).unwrap_or_default();
				for id in ids { let _ = stop_session(&sessions, &id); }
				tauri::async_runtime::block_on(window.state::<browser::BrowserState>().shutdown());
			}
		})
		.run(tauri::generate_context!())
		.expect("error while running Skiff");
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn stopping_a_session_does_not_wait_for_its_stdin_lock() {
		#[cfg(windows)]
		let mut command = {
			use std::os::windows::process::CommandExt;
			let mut command = Command::new("cmd");
			command.args(["/C", "more"]).creation_flags(0x08000000);
			command
		};
		#[cfg(not(windows))]
		let mut command = Command::new("cat");
		let mut child = command.stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
		let stdin = Arc::new(Mutex::new(child.stdin.take().unwrap()));
		let sessions = Arc::new(Mutex::new(HashMap::from([("test".to_string(), Proc { child: Mutex::new(child), stdin: Arc::clone(&stdin), browser_lease: None, codex_chat_id: None, codex_usage: None, claude_chat_id: None })])));
		let input = session_stdin(&sessions, "test").unwrap();
		assert!(sessions.try_lock().is_ok());
		let locked_input = input.lock().unwrap();
		let (sender, receiver) = std::sync::mpsc::channel();
		let worker_sessions = Arc::clone(&sessions);
		let worker = std::thread::spawn(move || { sender.send(stop_session(&worker_sessions, "test")).unwrap(); });
		let stopped = receiver.recv_timeout(std::time::Duration::from_secs(10));
		drop(locked_input);
		worker.join().unwrap();
		stopped.expect("stop must not wait for a blocked pipe writer").unwrap();
		assert!(sessions.lock().unwrap().is_empty());
	}

	#[test]
	fn rejects_relative_and_file_project_paths() {
		assert!(validate_project_directory("src".into()).is_err());
		assert!(validate_project_directory("".into()).is_err());
		let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
		assert!(validate_project_directory(manifest.to_string_lossy().into()).is_err());
	}

	#[test]
	fn reads_the_latest_system_prompt_snapshot() {
		let mut path = std::env::temp_dir();
		path.push(format!("skiff-system-prompt-{}.jsonl", std::process::id()));
		let lines = [
			serde_json::json!({"message": {"role": "user", "content": "hi"}}).to_string(),
			serde_json::json!({"message": {"role": "system", "sections": {"preamble": "first"}}}).to_string(),
			serde_json::json!({"message": {"role": "system", "sections": {"preamble": "second", "cwd": "D:/x"}}}).to_string(),
		];
		std::fs::write(&path, lines.join("\n")).unwrap();
		let snapshot = read_system_prompt_snapshot(&path.to_string_lossy()).unwrap();
		let map: std::collections::HashMap<_, _> = snapshot.sections.into_iter().map(|s| (s.name, s.text)).collect();
		assert_eq!(map.get("preamble").map(String::as_str), Some("second"));
		assert_eq!(map.get("cwd").map(String::as_str), Some("D:/x"));
		assert!(read_system_prompt_snapshot(&path.with_extension("missing").to_string_lossy()).is_err());
		let _ = std::fs::remove_file(&path);
	}

	#[test]
	fn replays_system_prompt_patches_in_pi_order_on_the_latest_branch() {
		let path = std::env::temp_dir().join(format!("skiff-system-prompt-branch-{}.jsonl", std::process::id()));
		let lines = [
			r#"{"type":"session","id":"header"}"#,
			r#"{"id":"a","parentId":null,"message":{"role":"system","content":"original","sections":{"preamble":"role","tools":"initial","addendum":"extra","project_context":"project","cwd":"old path"}}}"#,
			r#"{"id":"b","parentId":"a","message":{"role":"system","content":"other branch","sections":{"preamble":"wrong"}}}"#,
			r#"{"id":"c","parentId":"a","message":{"role":"system","content":[{"type":"text","text":"line 1"},{"type":"text","text":"line 2"}],"sections":{"tools":"updated","cwd":null,"extra_section":"custom"}}}"#,
			r#"{"id":"d","parentId":"c","message":{"role":"system","content":"","toolsAdded":[]}}"#,
			r#"{"id":"e","parentId":"d","message":{"role":"user","content":"hello"}}"#,
			r#"{"id":"incomplete""#,
		];
		std::fs::write(&path, lines.join("\n")).unwrap();
		let snapshot = read_system_prompt_snapshot(&path.to_string_lossy()).unwrap();
		let _ = std::fs::remove_file(&path);
		assert_eq!(snapshot.content, "original\n\nline 1\nline 2");
		assert_eq!(snapshot.sections.iter().map(|s| (s.name.as_str(), s.text.as_str())).collect::<Vec<_>>(), [
			("preamble", "role"), ("tools", "updated"), ("addendum", "extra"), ("project_context", "project"), ("extra_section", "custom")
		]);
	}

	#[test]
	fn project_paths_are_canonical_and_have_a_display_name() {
		let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
		let project = validate_project_directory(root.to_string_lossy().into()).unwrap();
		assert!(PathBuf::from(&project.path).is_absolute());
		assert!(PathBuf::from(&project.path).is_dir());
		assert!(!project.name.is_empty());
		assert!(!project.path.starts_with("\\\\?\\"));
	}

	#[cfg(windows)]
	#[test]
	fn unwrap_node_shim_resolves_node_and_script() {
		let dir = std::env::temp_dir().join(format!("skiff-shim-{}", std::process::id()));
		let _ = std::fs::remove_dir_all(&dir);
		std::fs::create_dir_all(dir.join("node_modules/pkg")).unwrap();
		let shim = dir.join("pi.cmd");
		std::fs::write(&shim, "@ECHO off\r\n\"%_prog%\" \"%dp0%\\node_modules\\pkg\\cli.js\" %*\r\n").unwrap();
		std::fs::write(dir.join("node_modules/pkg/cli.js"), "// fixture").unwrap();

		let (program, args) = unwrap_node_shim(&shim).expect("npm shim should unwrap");
		assert_eq!(program, "node");
		assert_eq!(args.len(), 1);
		assert!(PathBuf::from(&args[0]).is_file());

		let _ = std::fs::remove_dir_all(&dir);
	}
}
