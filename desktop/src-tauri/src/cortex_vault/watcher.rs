//! Filesystem events → vault-relative markdown paths. Debounced, so an agent
//! writing eight files or a git checkout is one reindex, not eight.

use std::path::Path;
use std::time::Duration;

use notify_debouncer_full::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{
    new_debouncer, DebounceEventResult, DebouncedEvent, Debouncer, RecommendedCache,
};

use super::VaultError;

/// Long enough to coalesce a burst, short enough to feel immediate.
const DEBOUNCE: Duration = Duration::from_millis(200);

/// The concrete debouncer this module hands back. Keeping it alive keeps the
/// watch alive; dropping it stops the watch.
pub type VaultWatch = Debouncer<RecommendedWatcher, RecommendedCache>;

/// Turn a batch of debounced events into the markdown paths worth reindexing.
pub fn changed_markdown_paths(
    root: &Path,
    events: &[DebouncedEvent],
    ignores: &[String],
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for event in events {
        for path in &event.paths {
            let Some(rel) = relative_markdown(root, path, ignores) else {
                continue;
            };
            if !out.contains(&rel) {
                out.push(rel);
            }
        }
    }
    out
}

fn relative_markdown(root: &Path, path: &Path, ignores: &[String]) -> Option<String> {
    let rel = path
        .strip_prefix(root)
        .ok()?
        .to_string_lossy()
        .replace('\\', "/");
    if !rel.to_lowercase().ends_with(".md") {
        return None;
    }
    let ignored = rel
        .split('/')
        .any(|part| ignores.iter().any(|i| i.eq_ignore_ascii_case(part)));
    if ignored {
        return None;
    }
    Some(rel)
}

/// Start watching a vault. The returned watch must be kept alive.
pub fn watch<F>(
    root: &Path,
    ignores: Vec<String>,
    mut on_change: F,
) -> Result<VaultWatch, VaultError>
where
    F: FnMut(Vec<String>) + Send + 'static,
{
    let watched_root = root.to_path_buf();
    let mut debouncer = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        // A dropped batch is not fatal: the next change re-triggers the reindex.
        if let Ok(events) = result {
            let paths = changed_markdown_paths(&watched_root, &events, &ignores);
            if !paths.is_empty() {
                on_change(paths);
            }
        }
    })
    .map_err(|e| VaultError::NotFound(format!("watch init: {e}")))?;

    debouncer
        .watch(root, RecursiveMode::Recursive)
        .map_err(|e| VaultError::NotFound(format!("watch {}: {e}", root.display())))?;
    Ok(debouncer)
}
