//! Read a local Cortex vault (markdown files) off disk for the Brain view.
//!
//! The Brain view's data source is dual (local + relay); this is the local
//! half. The Tauri command wraps the pure `read_cortex_files` walker
//! (unit-tested in `cortex_tests.rs`) so the walk logic stays testable without
//! a running app.

use std::path::Path;

use serde::Serialize;

/// One markdown file from the Cortex vault: its path relative to the vault
/// root (forward-slash separated) and its full content.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct CortexFile {
    pub path: String,
    pub content: String,
}

/// Recursively collect every `.md` file under `root`, returning each file's
/// root-relative forward-slash path and its content. Non-markdown files are
/// ignored. Results are sorted by path for deterministic output.
pub fn read_cortex_files(root: &Path) -> Result<Vec<CortexFile>, String> {
    if !root.is_dir() {
        return Err(format!("cortex vault not found: {}", root.display()));
    }
    let mut out = Vec::new();
    collect(root, root, &mut out)?;
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

/// Depth-first walk. `root` stays fixed so paths are relativised against it.
fn collect(root: &Path, dir: &Path, out: &mut Vec<CortexFile>) -> Result<(), String> {
    let entries = std::fs::read_dir(dir).map_err(|e| format!("read {}: {e}", dir.display()))?;
    for entry in entries {
        let entry = entry.map_err(|e| format!("entry in {}: {e}", dir.display()))?;
        let path = entry.path();
        let file_type = entry
            .file_type()
            .map_err(|e| format!("file type {}: {e}", path.display()))?;
        if file_type.is_dir() {
            collect(root, &path, out)?;
        } else if path.extension().is_some_and(|ext| ext == "md") {
            let content = std::fs::read_to_string(&path)
                .map_err(|e| format!("read {}: {e}", path.display()))?;
            let rel = path
                .strip_prefix(root)
                .map_err(|e| format!("relativise {}: {e}", path.display()))?;
            let rel = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            out.push(CortexFile { path: rel, content });
        }
    }
    Ok(())
}

/// Tauri command: read the configured Cortex vault directory.
#[tauri::command]
pub async fn read_cortex(path: String) -> Result<Vec<CortexFile>, String> {
    read_cortex_files(Path::new(&path))
}

#[cfg(test)]
#[path = "cortex_tests.rs"]
mod tests;
