//! Walking the vault. The cheap check is `(mtime, size)`: a file whose stat
//! matches the index is never read, which is what makes a rescan free.
//!
//! Known limit: a rewrite that keeps both the size and the mtime (possible on
//! filesystems with coarse mtime granularity) is not detected. The live watch
//! covers that case, and a manual reload always forces a reparse.

use std::collections::HashSet;
use std::path::Path;
use std::time::UNIX_EPOCH;

use rusqlite::Connection;

use super::index::{refresh_brain_kinds, remove_doc, upsert_doc, DocId, DocInput};
use super::queries::resolve_links;
use super::VaultError;

/// Documents applied per transaction. Small enough that a delta arrives while
/// a large vault is still scanning, large enough that commits are not the cost.
pub const BATCH_SIZE: usize = 64;

/// Folder names never worth indexing. Overridable from settings; this is the
/// default, matching the legacy `NON_BRAIN_SUBTREES` list.
pub fn default_ignores() -> Vec<String> {
    [
        ".git",
        ".buzz",
        ".obsidian",
        ".next",
        "node_modules",
        "venv",
        "__pycache__",
        "dist",
        "build",
        ".worktrees",
        "raw",
        "code",
        "demo-wikis",
        "archive",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// What one scan changed. Identities only — never payloads.
#[derive(Debug, Default, Clone)]
pub struct ScanOutcome {
    pub changed_docs: Vec<DocId>,
    pub removed_docs: Vec<DocId>,
    /// Files actually read and parsed.
    pub scanned: usize,
    /// Files whose stat matched the index and were skipped.
    pub skipped: usize,
}

impl ScanOutcome {
    fn absorb(&mut self, other: &ScanOutcome) {
        self.changed_docs.extend(&other.changed_docs);
        self.removed_docs.extend(&other.removed_docs);
        self.scanned += other.scanned;
        self.skipped += other.skipped;
    }
}

fn mtime_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Every markdown file under `root`, vault-relative with forward slashes.
fn collect(root: &Path, dir: &Path, ignores: &[String], out: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_dir() {
            if ignores.iter().any(|i| i.eq_ignore_ascii_case(&name)) {
                continue;
            }
            collect(root, &entry.path(), ignores, out);
        } else if name.to_lowercase().ends_with(".md") {
            if let Ok(rel) = entry.path().strip_prefix(root) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
}

/// Index one batch of relative paths inside a single transaction.
fn apply_batch(
    conn: &mut Connection,
    root: &Path,
    rel_paths: &[String],
) -> Result<ScanOutcome, VaultError> {
    let mut outcome = ScanOutcome::default();
    let tx = conn.transaction()?;
    for rel_path in rel_paths {
        let full = root.join(rel_path);
        let Ok(meta) = std::fs::metadata(&full) else {
            if let Some(id) = remove_doc(&tx, rel_path)? {
                outcome.removed_docs.push(id);
            }
            continue;
        };
        // A file we cannot decode is not fatal — it simply stays out of the index.
        let Ok(source) = std::fs::read_to_string(&full) else {
            continue;
        };
        let id = upsert_doc(
            &tx,
            &DocInput {
                rel_path: rel_path.clone(),
                mtime_ms: mtime_ms(&meta),
                size_bytes: meta.len() as i64,
                source,
            },
        )?;
        outcome.changed_docs.push(id);
        outcome.scanned += 1;
    }
    tx.commit()?;
    Ok(outcome)
}

/// Walk the whole vault, reading only files whose stat no longer matches.
///
/// `on_batch` fires after every committed batch so the UI can update while a
/// cold vault is still being indexed.
pub fn scan_vault(
    conn: &mut Connection,
    root: &Path,
    ignores: &[String],
    on_batch: &mut dyn FnMut(&ScanOutcome),
) -> Result<ScanOutcome, VaultError> {
    let mut on_disk = Vec::new();
    collect(root, root, ignores, &mut on_disk);

    let mut known = conn.prepare("SELECT rel_path, mtime_ms, size_bytes FROM doc")?;
    let indexed: Vec<(String, i64, i64)> = known
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    drop(known);

    let mut total = ScanOutcome::default();
    let mut stale = Vec::new();
    for rel_path in &on_disk {
        let Ok(meta) = std::fs::metadata(root.join(rel_path)) else {
            continue;
        };
        let matches = indexed.iter().any(|(path, mtime, size)| {
            path == rel_path && *mtime == mtime_ms(&meta) && *size == meta.len() as i64
        });
        if matches {
            total.skipped += 1;
        } else {
            stale.push(rel_path.clone());
        }
    }

    for chunk in stale.chunks(BATCH_SIZE) {
        let outcome = apply_batch(conn, root, chunk)?;
        total.absorb(&outcome);
        on_batch(&outcome);
    }

    // Anything indexed but no longer on disk is gone.
    let present: HashSet<&String> = on_disk.iter().collect();
    let mut removals = ScanOutcome::default();
    let tx = conn.transaction()?;
    for (rel_path, _, _) in &indexed {
        if !present.contains(rel_path) {
            if let Some(id) = remove_doc(&tx, rel_path)? {
                removals.removed_docs.push(id);
            }
        }
    }
    refresh_brain_kinds(&tx)?;
    resolve_links(&tx)?;
    tx.commit()?;

    total.absorb(&removals);
    if !removals.removed_docs.is_empty() {
        on_batch(&removals);
    }
    Ok(total)
}

/// Reindex exactly the named paths — the live-watch path. Paths that no longer
/// exist are removed rather than skipped.
pub fn scan_paths(
    conn: &mut Connection,
    root: &Path,
    rel_paths: &[String],
) -> Result<ScanOutcome, VaultError> {
    let mut total = ScanOutcome::default();
    for chunk in rel_paths.chunks(BATCH_SIZE) {
        total.absorb(&apply_batch(conn, root, chunk)?);
    }
    let tx = conn.transaction()?;
    refresh_brain_kinds(&tx)?;
    resolve_links(&tx)?;
    tx.commit()?;
    Ok(total)
}
