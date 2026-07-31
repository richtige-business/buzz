//! Read a local Cortex vault (markdown files) off disk for the Brain view.
//!
//! The Brain view's data source is dual (local + relay); this is the local
//! half. The Tauri command wraps the pure `read_cortex_files` walker
//! (unit-tested in `cortex_tests.rs`) so the walk logic stays testable without
//! a running app.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use buzz_core_pkg::kind::KIND_LONG_FORM;
use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, RecommendedCache};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::{app_state::AppState, relay::query_relay};

/// Tauri event emitted when the watched Cortex vault changes on disk.
pub const CORTEX_CHANGED_EVENT: &str = "cortex-changed";

/// Holds the live filesystem debouncer so it isn't dropped (dropping stops the
/// watch). Replacing it re-points the watch at a new vault path.
#[derive(Default)]
pub struct CortexWatcher(pub Mutex<Option<Debouncer<RecommendedWatcher, RecommendedCache>>>);

/// One markdown file from the Cortex vault: its path relative to the vault
/// root (forward-slash separated) and its full content.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
pub struct CortexFile {
    pub path: String,
    pub content: String,
}

/// Validated result of importing an existing local Cortex vault.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CortexImportResult {
    /// Canonical path to the imported source vault.
    pub source_path: PathBuf,
    /// Number of imported Markdown files.
    pub file_count: usize,
    /// Imported files with their original Markdown content.
    pub files: Vec<CortexFile>,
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

/// Validate an existing vault path and return its Markdown files unchanged.
pub fn import_cortex_vault(root: &Path) -> Result<CortexImportResult, String> {
    if root.as_os_str().is_empty() {
        return Err("empty cortex vault path".to_string());
    }
    let source_path = root
        .canonicalize()
        .map_err(|e| format!("invalid cortex vault {}: {e}", root.display()))?;
    if !source_path.is_dir() {
        return Err(format!(
            "cortex vault is not a directory: {}",
            source_path.display()
        ));
    }
    let files = read_cortex_files(&source_path)?;
    let file_count = files.len();
    Ok(CortexImportResult {
        source_path,
        file_count,
        files,
    })
}

/// Tauri command: validate and import an existing Cortex vault.
#[tauri::command]
pub async fn import_cortex(path: String) -> Result<CortexImportResult, String> {
    import_cortex_vault(Path::new(&path))
}

/// Resolve a vault-relative path to an absolute path, refusing anything that
/// would escape the vault (absolute paths, or any `..`/root component). This is
/// the write/read-one safety gate — an agent-editable path must stay inside the
/// vault.
pub fn resolve_in_vault(vault: &Path, rel: &str) -> Result<std::path::PathBuf, String> {
    use std::path::Component;
    let rel_path = Path::new(rel);
    for component in rel_path.components() {
        match component {
            Component::Normal(_) => {}
            _ => return Err(format!("unsafe cortex path: {rel}")),
        }
    }
    if rel_path.as_os_str().is_empty() {
        return Err("empty cortex path".to_string());
    }
    Ok(vault.join(rel_path))
}

/// Tauri command: read a single vault file's content (for the node editor).
#[tauri::command]
pub async fn read_cortex_file(path: String, rel_path: String) -> Result<String, String> {
    let target = resolve_in_vault(Path::new(&path), &rel_path)?;
    std::fs::read_to_string(&target).map_err(|e| format!("read {}: {e}", target.display()))
}

/// Tauri command: write a single vault file (node editing → back to disk). The
/// filesystem watch then reloads the graph.
#[tauri::command]
pub async fn write_cortex(path: String, rel_path: String, content: String) -> Result<(), String> {
    let target = resolve_in_vault(Path::new(&path), &rel_path)?;
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("mkdir {}: {e}", parent.display()))?;
    }
    std::fs::write(&target, content).map_err(|e| format!("write {}: {e}", target.display()))
}

/// Synthesize a `CortexFile` from a relay brain note (kind 30023) so it flows
/// through the same vault-extraction pipeline as an on-disk note. `key` (the
/// note's `d` tag or id) becomes the filename → its entity self-name; `t` tags
/// become the `topic` facet.
pub fn relay_brain_cortex_file(key: &str, tags: &[String], content: &str) -> CortexFile {
    let tag_list = tags.join(", ");
    CortexFile {
        path: format!("relay/{key}.md"),
        content: format!("---\ntype: knowledge\ntags: [{tag_list}]\n---\n{content}"),
    }
}

/// Tauri command: start (or re-point) a debounced recursive watch on the Cortex
/// vault. On any change it emits `cortex-changed` so the Brain view reloads —
/// live-watch for the local half (the relay half uses a live subscription).
#[tauri::command]
pub fn watch_cortex(
    path: String,
    app: AppHandle,
    state: State<'_, CortexWatcher>,
) -> Result<(), String> {
    let root = Path::new(&path);
    if !root.is_dir() {
        return Err(format!("cortex vault not found: {path}"));
    }

    let emit_app = app.clone();
    let mut debouncer = new_debouncer(
        Duration::from_millis(250),
        None,
        move |result: DebounceEventResult| {
            // A batch of ≥1 real change → one reload signal. Errors are ignored:
            // a dropped event just means the next change re-triggers the reload.
            if result.map(|events| !events.is_empty()).unwrap_or(false) {
                let _ = emit_app.emit(CORTEX_CHANGED_EVENT, ());
            }
        },
    )
    .map_err(|e| format!("watch init: {e}"))?;

    debouncer
        .watch(root, RecursiveMode::Recursive)
        .map_err(|e| format!("watch {path}: {e}"))?;

    // Replacing the stored debouncer drops the previous one, stopping its watch.
    *state.0.lock().map_err(|e| e.to_string())? = Some(debouncer);
    Ok(())
}

/// Tauri command: read brain-bearing notes from the relay (the relay half of the
/// Brain view's dual source). Long-form notes (kind 30023) are the shared
/// knowledge surface; each is mapped to a `CortexFile` for the same pipeline.
#[tauri::command]
pub async fn read_relay_brain(state: State<'_, AppState>) -> Result<Vec<CortexFile>, String> {
    let filter = serde_json::json!({ "kinds": [KIND_LONG_FORM], "limit": 2000 });
    let events = query_relay(&state, &[filter]).await?;

    let mut out = Vec::new();
    for ev in events {
        if ev.verify().is_err() {
            continue;
        }
        let key = ev
            .tags
            .iter()
            .find(|t| t.kind().to_string() == "d")
            .and_then(|t| t.content())
            .map(str::to_string)
            .unwrap_or_else(|| ev.id.to_hex());
        let tags: Vec<String> = ev
            .tags
            .iter()
            .filter(|t| t.kind().to_string() == "t")
            .filter_map(|t| t.content().map(str::to_string))
            .collect();
        out.push(relay_brain_cortex_file(&key, &tags, &ev.content));
    }
    Ok(out)
}

#[cfg(test)]
#[path = "cortex_tests.rs"]
mod tests;
