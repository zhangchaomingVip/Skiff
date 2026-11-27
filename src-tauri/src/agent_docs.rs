//! Skiff-owned documentation for the agent.
//!
//! The prompt's `<docs>` section points here instead of at the engine's own
//! documentation, so Skiff decides what the model knows about its harness: a
//! page exists only when a real user task needs it, and it is written in
//! Skiff's vocabulary. The pages are embedded in the binary and rewritten only
//! when their content differs, so an upgrade always ships the matching copy.
//!
//! The pages live under Skiff's own app data directory (not the engine's), and
//! the path reaches the prompt extension through `SKIFF_AGENT_DOCS`.

use std::fs;
use std::path::{Path, PathBuf};

pub const DIR_NAME: &str = "agent-docs";

const PAGES: &[(&str, &str)] = &[
	("skills.md", include_str!("agent_docs/skills.md")),
	("upstream.md", include_str!("agent_docs/upstream.md")),
];

/// Install the bundled pages under `root` and return the directory the prompt points at.
pub fn ensure(root: &Path) -> Result<PathBuf, String> {
	let dir = root.join(DIR_NAME);
	fs::create_dir_all(&dir).map_err(|error| format!("无法创建 Skiff 文档目录: {error}"))?;
	for (name, source) in PAGES {
		let path = dir.join(name);
		if fs::read_to_string(&path).ok().as_deref() == Some(source) {
			continue;
		}
		fs::write(&path, source).map_err(|error| format!("无法写入 Skiff 文档 {name}: {error}"))?;
	}
	Ok(dir)
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn writes_pages_once_and_keeps_them_in_sync() {
		let root = std::env::temp_dir().join(format!("skiff-agent-docs-{}", std::process::id()));
		let _ = fs::remove_dir_all(&root);
		let dir = ensure(&root).expect("install");
		assert_eq!(dir, root.join(DIR_NAME));
		for (name, source) in PAGES {
			assert_eq!(fs::read_to_string(dir.join(name)).expect("read"), *source);
		}
		// A user edit is overwritten on the next launch; anything else is left alone.
		fs::write(dir.join("skills.md"), "stale").expect("edit");
		fs::write(dir.join("notes.md"), "keep me").expect("note");
		ensure(&root).expect("reinstall");
		assert_eq!(fs::read_to_string(dir.join("skills.md")).expect("reread"), PAGES[0].1);
		assert_eq!(fs::read_to_string(dir.join("notes.md")).expect("note"), "keep me");
		let _ = fs::remove_dir_all(&root);
	}

	#[test]
	fn pages_stay_short_and_free_of_engine_branding() {
		for (name, source) in PAGES {
			assert!(source.len() < 2_200, "{name} must stay a one-screen read");
			let lower = source.to_lowercase();
			assert!(!lower.contains("pi coding-agent"), "{name} must not name the engine");
			assert!(!lower.contains("~/.pi/agent"), "{name} must not point at the engine directory");
		}
	}
}
