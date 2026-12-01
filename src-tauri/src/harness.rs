//! Passive CLI checks share the launcher's resolution rules with real sessions.
use std::{io::Read, path::PathBuf, process::{Child, Command, Stdio}, time::{Duration, Instant}};
use serde::{Deserialize, Serialize};

/// Node's CJS resolver collapses Windows verbatim paths (`\\?\C:\...`) to a bare
/// drive, then `realpathSync('C:')` fails with EISDIR. Strip the device prefix
/// before handing a script path to a Node child (Node 24.19.0, nodejs/node#60438).
pub(crate) fn plain_path(path: PathBuf) -> PathBuf {
	#[cfg(windows)]
	{
		let text = path.to_string_lossy();
		if let Some(rest) = text.strip_prefix(r"\\?\UNC\") { return PathBuf::from(format!(r"\\{rest}")); }
		if let Some(rest) = text.strip_prefix(r"\\?\") { return PathBuf::from(rest); }
	}
	path
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HarnessKind { Pi, Codex, Claude }

impl HarnessKind {
	fn name(self) -> &'static str { match self { Self::Pi => "pi", Self::Codex => "Codex CLI", Self::Claude => "Claude Code" } }
	fn executable(self) -> &'static str { match self { Self::Pi => "pi", Self::Codex => "codex", Self::Claude => "claude" } }
}

#[derive(Serialize)]
pub struct HarnessStatus { pub(crate) path: String, pub(crate) version: String }

pub(crate) fn resolve_path(engine: HarnessKind, explicit: Option<&str>) -> Result<PathBuf, String> {
	let configured = explicit.map(str::trim).filter(|value| !value.is_empty()).map(str::to_owned)
		.or_else(|| match engine {
			HarnessKind::Pi => std::env::var("SKIFF_PI_PATH").ok().filter(|value| !value.trim().is_empty())
				.or_else(|| std::env::var("PI_CLI_PATH").ok().filter(|value| !value.trim().is_empty())),
			HarnessKind::Codex => std::env::var("SKIFF_CODEX_PATH").ok().filter(|value| !value.trim().is_empty()),
			HarnessKind::Claude => std::env::var("SKIFF_CLAUDE_PATH").ok().filter(|value| !value.trim().is_empty()),
		});
	let candidate = configured.as_deref().map(str::trim).unwrap_or(engine.executable());
	let path = PathBuf::from(candidate);
	let found = if path.is_file() { Some(path) } else { crate::find_on_path(candidate) };
	let found = found.ok_or_else(|| if configured.is_some() {
		format!("未找到指定的 {} 程序，请检查路径", engine.name())
	} else {
		format!("未找到 {}，请安装后在设置中指定程序路径", engine.name())
	})?;
	// Resolve before the child switches to its project cwd, just as the detector does.
	std::path::absolute(found).map_err(|_| format!("无法解析 {} 程序的绝对路径", engine.name()))
}

fn output(mut command: Command, argument: &str, label: &str) -> Result<String, String> {
	#[cfg(windows)] { use std::os::windows::process::CommandExt; command.creation_flags(0x08000000); }
	let mut child = command.arg(argument).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped())
		.spawn().map_err(|_| format!("无法启动 {label}，请检查程序路径"))?;
	// Help output can exceed the Windows pipe buffer; drain while waiting for exit.
	let mut stdout = child.stdout.take().ok_or_else(|| format!("无法读取 {label} 输出"))?;
	let mut stderr = child.stderr.take().ok_or_else(|| format!("无法读取 {label} 诊断"))?;
	let reader = std::thread::spawn(move || {
		let mut result = Vec::new(); let mut buffer = [0_u8; 4096];
		loop {
			let count = stdout.read(&mut buffer)?;
			if count == 0 { break; }
			let retained = count.min(65_536_usize.saturating_sub(result.len()));
			result.extend_from_slice(&buffer[..retained]);
		}
		Ok::<_, std::io::Error>(result)
	});
	std::thread::spawn(move || { let _ = std::io::copy(&mut stderr, &mut std::io::sink()); });
	let deadline = Instant::now() + Duration::from_secs(10);
	let status = loop {
		match child.try_wait() {
			Ok(Some(status)) => break status,
			Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(25)),
			result => {
				stop_probe(&mut child);
				return Err(if result.is_err() { format!("无法检查 {label} 进程") } else { format!("{label} 程序检测超时") });
			}
		}
	};
	let bytes = reader.join().map_err(|_| format!("无法读取 {label} 检测结果"))?.map_err(|_| format!("无法读取 {label} 检测结果"))?;
	if !status.success() { return Err(format!("{label} 程序检测失败，请检查路径")); }
	Ok(String::from_utf8_lossy(&bytes).trim().to_string())
}

fn stop_probe(child: &mut Child) {
	#[cfg(windows)] {
		use std::os::windows::process::CommandExt;
		let _ = Command::new("taskkill").creation_flags(0x08000000).args(["/F", "/T", "/PID", &child.id().to_string()]).output();
	}
	let _ = child.kill(); let _ = child.wait();
}

fn pi_command(path: &str) -> Result<Command, String> {
	let (program, args) = crate::resolve_pi(Some(path))?;
	let mut command = Command::new(program); command.args(args); Ok(command)
}

fn is_pi_help(help: &str) -> bool { help.starts_with("pi ") && help.contains("--mode") && help.contains("rpc") }

pub(crate) fn check_status(engine: HarnessKind, explicit: Option<&str>) -> Result<HarnessStatus, String> {
	let path = resolve_path(engine, explicit)?;
	let path = path.to_string_lossy().to_string();
	let version = match engine {
		HarnessKind::Claude => {
			let executable = crate::claude::executable(Some(&path))?;
			let version = output(Command::new(executable), "--version", engine.name())?;
			if !version.contains("Claude Code") { return Err("所选程序不是 Claude Code".into()); }
			version
		}
		HarnessKind::Codex => {
			let version = output(crate::codex::command(Some(&path))?, "--version", engine.name())?;
			if !version.starts_with("codex") { return Err("所选程序不是 Codex CLI".into()); }
			version
		}
		HarnessKind::Pi => {
			let version = output(pi_command(&path)?, "--version", engine.name())?;
			if version.is_empty() || !is_pi_help(&output(pi_command(&path)?, "--help", engine.name())?) {
				return Err("所选程序不是支持 RPC 模式的 pi CLI".into());
			}
			version
		}
	};
	Ok(HarnessStatus { path, version })
}

#[tauri::command]
pub async fn harness_status(engine: HarnessKind, path: Option<String>) -> Result<HarnessStatus, String> {
	tauri::async_runtime::spawn_blocking(move || check_status(engine, path.as_deref())).await.map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
	use super::*;

	#[cfg(windows)]
	#[test]
	fn verbatim_paths_are_flattened_before_they_reach_node() {
		assert_eq!(plain_path(PathBuf::from(r"\\?\C:\Program Files\Skiff\claude-runtime")), PathBuf::from(r"C:\Program Files\Skiff\claude-runtime"));
		assert_eq!(plain_path(PathBuf::from(r"\\?\UNC\server\share\helper.mjs")), PathBuf::from(r"\\server\share\helper.mjs"));
		assert_eq!(plain_path(PathBuf::from(r"C:\plain\path")), PathBuf::from(r"C:\plain\path"));
	}

	#[test]
	fn invalid_explicit_path_never_falls_back_to_an_installed_cli() {
		let missing = std::env::temp_dir().join(format!("skiff-missing-{}", uuid::Uuid::new_v4())).join("pi.exe");
		let path = missing.to_string_lossy();
		assert!(resolve_path(HarnessKind::Pi, Some(&path)).is_err());
		assert!(resolve_path(HarnessKind::Codex, Some(&path)).is_err());
		assert!(crate::resolve_pi(Some(&path)).is_err());
	}

	#[test]
	fn explicit_path_with_spaces_is_used_as_one_program() {
		let root = std::env::temp_dir().join(format!("skiff harness {}", uuid::Uuid::new_v4()));
		std::fs::create_dir_all(&root).unwrap();
		let executable = root.join("pi.exe");
		std::fs::write(&executable, b"fixture").unwrap();
		let text = executable.to_string_lossy();
		assert_eq!(resolve_path(HarnessKind::Pi, Some(&format!("  {text}  "))).unwrap(), executable);
		assert_eq!(crate::resolve_pi(Some(&text)).unwrap(), (text.to_string(), Vec::new()));
		std::fs::remove_file(executable).unwrap(); std::fs::remove_dir(root).unwrap();
	}

	#[test]
	fn version_alone_does_not_make_an_unrelated_program_pi() {
		assert!(!is_pi_help("node --help --mode rpc"));
		assert!(!is_pi_help("pi --help"));
		assert!(is_pi_help("pi - AI coding assistant\n--mode text, json, or rpc"));
	}

	#[test]
	fn relative_launcher_is_resolved_before_project_cwd_is_applied() {
		let relative = PathBuf::from(format!("skiff-harness-relative-{}.exe", uuid::Uuid::new_v4()));
		let expected = std::env::current_dir().unwrap().join(&relative);
		std::fs::write(&relative, b"fixture").unwrap();
		let text = relative.to_string_lossy();
		let resolved = resolve_path(HarnessKind::Codex, Some(&text));
		let pi = crate::resolve_pi(Some(&text));
		let codex = crate::codex::command(Some(&text));
		std::fs::remove_file(&relative).unwrap();
		assert_eq!(resolved.unwrap(), expected);
		assert_eq!(PathBuf::from(pi.unwrap().0), expected);
		let mut codex = codex.unwrap();
		codex.current_dir(std::env::temp_dir());
		assert_eq!(codex.get_program(), expected.as_os_str());
	}

	#[cfg(windows)]
	#[test]
	fn probe_drains_output_larger_than_a_pipe_without_exposing_stderr() {
		let script = std::env::temp_dir().join(format!("skiff-probe-{}.ps1", uuid::Uuid::new_v4()));
		std::fs::write(&script, "[Console]::Out.Write(('x' * 70000)); [Console]::Error.Write(('private' * 10000)); exit 0;\n").unwrap();
		let mut command = Command::new("powershell.exe");
		command.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]).arg(&script);
		let output = output(command, "--version", "fixture");
		std::fs::remove_file(script).unwrap();
		assert_eq!(output.unwrap(), "x".repeat(65_536));
	}
}
