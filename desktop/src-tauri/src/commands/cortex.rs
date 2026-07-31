//! Read a local Cortex vault (markdown files) off disk for the Brain view.
//!
//! The Brain view's data source is dual (local + relay); this is the local
//! half. The Tauri command wraps the pure `read_cortex_files` walker
//! (unit-tested in `cortex_tests.rs`) so the walk logic stays testable without
//! a running app.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use std::time::{SystemTime, UNIX_EPOCH};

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

/// Paths created for a nested Sub-Brain.
#[derive(Serialize, Debug, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CortexSubBrainResult {
    pub folder_path: String,
    pub anchor_path: String,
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
            if path.file_name().is_some_and(|name| name == ".brain-trash") {
                continue;
            }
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

fn relative_path_string(root: &Path, path: &Path) -> Result<String, String> {
    path.strip_prefix(root)
        .map_err(|error| format!("relativise {}: {error}", path.display()))
        .map(|relative| {
            relative
                .components()
                .map(|component| component.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/")
        })
}

fn existing_cortex_directory(root: &Path, relative: &str) -> Result<(PathBuf, PathBuf), String> {
    let canonical_root = root
        .canonicalize()
        .map_err(|error| format!("invalid cortex vault {}: {error}", root.display()))?;
    if !canonical_root.is_dir() {
        return Err(format!(
            "cortex vault is not a directory: {}",
            canonical_root.display()
        ));
    }
    let candidate = if relative.trim().is_empty() {
        canonical_root.clone()
    } else {
        resolve_in_vault(&canonical_root, relative)?
    };
    let canonical_candidate = candidate
        .canonicalize()
        .map_err(|error| format!("invalid cortex folder {}: {error}", candidate.display()))?;
    if !canonical_candidate.is_dir() || !canonical_candidate.starts_with(&canonical_root) {
        return Err(format!("unsafe cortex folder: {relative}"));
    }
    Ok((canonical_root, canonical_candidate))
}

fn sanitize_cortex_name(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    let without_extension = if trimmed.to_ascii_lowercase().ends_with(".md") {
        &trimmed[..trimmed.len().saturating_sub(3)]
    } else {
        trimmed
    };
    let mut sanitized = String::with_capacity(without_extension.len());
    for character in without_extension.chars() {
        if matches!(
            character,
            '/' | ':' | '\\' | '?' | '%' | '*' | '"' | '<' | '>' | '|'
        ) {
            sanitized.push('-');
        } else {
            sanitized.push(character);
        }
    }
    let compact = sanitized.split_whitespace().collect::<Vec<_>>().join(" ");
    if compact.is_empty() {
        fallback.to_string()
    } else {
        compact
    }
}

fn next_available_file(parent: &Path, base_name: &str) -> PathBuf {
    let mut index = 1usize;
    loop {
        let suffix = if index == 1 {
            String::new()
        } else {
            format!(" {index}")
        };
        let candidate = parent.join(format!("{base_name}{suffix}.md"));
        if !candidate.exists() {
            return candidate;
        }
        index += 1;
    }
}

fn next_available_directory(parent: &Path, base_name: &str) -> PathBuf {
    let mut index = 1usize;
    loop {
        let suffix = if index == 1 {
            String::new()
        } else {
            format!(" {index}")
        };
        let candidate = parent.join(format!("{base_name}{suffix}"));
        if !candidate.exists() {
            return candidate;
        }
        index += 1;
    }
}

/// Create a uniquely named Markdown note inside an existing vault folder.
pub fn create_cortex_markdown_file(
    root: &Path,
    parent: &str,
    title: &str,
) -> Result<String, String> {
    let (canonical_root, parent) = existing_cortex_directory(root, parent)?;
    let base_name = sanitize_cortex_name(title, "New Note");
    let target = next_available_file(&parent, &base_name);
    std::fs::write(&target, format!("# {base_name}\n\n"))
        .map_err(|error| format!("write {}: {error}", target.display()))?;
    relative_path_string(&canonical_root, &target)
}

/// Create a uniquely named folder and its hidden projection marker.
pub fn create_cortex_directory(root: &Path, parent: &str, name: &str) -> Result<String, String> {
    let (canonical_root, parent) = existing_cortex_directory(root, parent)?;
    let sanitized = sanitize_cortex_name(name, "New Folder");
    let visible_name = sanitized.trim_start_matches('.');
    let target = next_available_directory(
        &parent,
        if visible_name.is_empty() {
            "New Folder"
        } else {
            visible_name
        },
    );
    std::fs::create_dir(&target).map_err(|error| format!("mkdir {}: {error}", target.display()))?;
    std::fs::write(target.join(".brain-folder.md"), "")
        .map_err(|error| format!("write folder marker: {error}"))?;
    relative_path_string(&canonical_root, &target)
}

/// Create the original Big Brain Sub-Brain scaffold below an existing folder.
pub fn create_cortex_sub_brain_files(
    root: &Path,
    parent: &str,
    name: &str,
) -> Result<CortexSubBrainResult, String> {
    let (canonical_root, parent_directory) = existing_cortex_directory(root, parent)?;
    let base = sanitize_cortex_name(name, "New");
    let slug = if base.to_ascii_lowercase().ends_with("-brain") {
        base
    } else {
        format!("{base}-brain")
    };
    let target = next_available_directory(&parent_directory, &slug);
    std::fs::create_dir(&target).map_err(|error| format!("mkdir {}: {error}", target.display()))?;
    let folder_name = target
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "created Sub-Brain has no valid folder name".to_string())?;
    let title = folder_name
        .trim_end_matches("-brain")
        .replace(['-', '_'], " ")
        .split_whitespace()
        .map(|part| {
            let mut chars = part.chars();
            chars
                .next()
                .map(|first| first.to_uppercase().collect::<String>() + chars.as_str())
                .unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ");
    let date = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let parent_name = parent_directory
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("Cortex");
    let anchor = target.join(format!("{folder_name}.md"));
    let content = format!(
        "---\ntype: brain\nstatus: active\npriority: now\ncreated: {date}\nlast_updated: {date}\ncreated_by: user:local\nupdated_by: user:local\ntags: [brain, sub-brain]\n---\n\n# {title} Brain\n\n## Role In The Big Brain\n\n- **Owns:**\n- **Does not own:**\n- **Connects to:** [[../{parent_name}]]\n- **Entry point:** this file is the anchor + local map for {title}.\n\n## Navigation Map\n\n"
    );
    std::fs::write(&anchor, content)
        .map_err(|error| format!("write {}: {error}", anchor.display()))?;
    std::fs::write(
        target.join("log.md"),
        format!(
            "# {title} Brain — Log\n\nAppend-only. Newest entries at the bottom.\n\n### [{date}] setup | {title} sub-brain created\n- Summary: scaffolded {folder_name} (anchor + standard folders).\n"
        ),
    )
    .map_err(|error| format!("write Sub-Brain log: {error}"))?;
    for child in ["concepts", "entities", "sources", "syntheses", "projects"] {
        let directory = target.join(child);
        std::fs::create_dir(&directory)
            .map_err(|error| format!("mkdir {}: {error}", directory.display()))?;
        std::fs::write(directory.join(".gitkeep"), "")
            .map_err(|error| format!("write Sub-Brain marker: {error}"))?;
        std::fs::write(directory.join(".brain-folder.md"), "")
            .map_err(|error| format!("write Brain projection marker: {error}"))?;
    }
    Ok(CortexSubBrainResult {
        folder_path: relative_path_string(&canonical_root, &target)?,
        anchor_path: relative_path_string(&canonical_root, &anchor)?,
    })
}

/// Create a top-level Buzz Brain module inside the canonical local Cortex.
pub fn create_cortex_brain_files(root: &Path, name: &str) -> Result<CortexSubBrainResult, String> {
    create_cortex_sub_brain_files(root, "", name)
}

/// Atomically move a nested folder into the vault's recoverable Brain trash.
pub fn trash_cortex_directory(root: &Path, folder: &str) -> Result<String, String> {
    if folder.trim().is_empty() || folder.split('/').next() == Some(".brain-trash") {
        return Err("cannot trash the Cortex root or Brain trash".to_string());
    }
    let (canonical_root, target) = existing_cortex_directory(root, folder)?;
    if target == canonical_root {
        return Err("cannot trash the Cortex root".to_string());
    }
    let trash_root = canonical_root.join(".brain-trash");
    match std::fs::symlink_metadata(&trash_root) {
        Ok(metadata) if metadata.file_type().is_symlink() => {
            return Err("Brain trash must not be a symbolic link".to_string());
        }
        Ok(metadata) if !metadata.is_dir() => {
            return Err("Brain trash is not a directory".to_string());
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            std::fs::create_dir(&trash_root)
                .map_err(|error| format!("mkdir {}: {error}", trash_root.display()))?;
        }
        Err(error) => {
            return Err(format!(
                "inspect Brain trash {}: {error}",
                trash_root.display()
            ));
        }
    }
    let trash_root = trash_root
        .canonicalize()
        .map_err(|error| format!("validate Brain trash: {error}"))?;
    if !trash_root.starts_with(&canonical_root) || trash_root == canonical_root {
        return Err("Brain trash escaped the Cortex vault".to_string());
    }
    let name = target
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "folder has no valid name".to_string())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("clock error: {error}"))?
        .as_millis();
    let destination = next_available_directory(&trash_root, &format!("{stamp}__{name}"));
    std::fs::rename(&target, &destination)
        .map_err(|error| format!("move {} to Brain trash: {error}", target.display()))?;
    relative_path_string(&canonical_root, &destination)
}

#[tauri::command]
/// Tauri boundary for creating one top-level Buzz Brain module.
pub async fn create_cortex_brain(
    path: String,
    name: String,
) -> Result<CortexSubBrainResult, String> {
    create_cortex_brain_files(Path::new(&path), &name)
}

#[tauri::command]
/// Tauri boundary for creating one Markdown note in the Cortex.
pub async fn create_cortex_markdown(
    path: String,
    parent_path: String,
    title: String,
) -> Result<String, String> {
    create_cortex_markdown_file(Path::new(&path), &parent_path, &title)
}

#[tauri::command]
/// Tauri boundary for creating one folder in the Cortex.
pub async fn create_cortex_folder(
    path: String,
    parent_path: String,
    name: String,
) -> Result<String, String> {
    create_cortex_directory(Path::new(&path), &parent_path, &name)
}

#[tauri::command]
/// Tauri boundary for creating a complete Sub-Brain scaffold.
pub async fn create_cortex_sub_brain(
    path: String,
    parent_path: String,
    name: String,
) -> Result<CortexSubBrainResult, String> {
    create_cortex_sub_brain_files(Path::new(&path), &parent_path, &name)
}

#[tauri::command]
/// Tauri boundary for recoverably removing a Sub-Brain folder.
pub async fn trash_cortex_folder(path: String, folder_path: String) -> Result<String, String> {
    trash_cortex_directory(Path::new(&path), &folder_path)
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
