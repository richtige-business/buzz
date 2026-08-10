//! The Tauri surface. Commands answer small questions; one event channel
//! carries deltas. Nothing here ever sends the corpus.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use super::queries::{
    backlinks as query_backlinks, doc_ancestors as query_doc_ancestors, doc_meta as query_doc_meta,
    doc_rel_path, graph_nodes as query_graph_nodes, resolve_one_link, tree_children, Backlink,
    DocMeta, GraphNode, TreeEntry,
};
use super::scanner::{default_ignores, scan_paths, scan_vault};
use super::schema::open_index;
use super::watcher::{self, VaultWatch};

pub const DELTA_EVENT: &str = "cortex://delta";

/// What one change round touched. Identities only.
#[derive(Debug, Clone, Serialize)]
pub struct CortexDelta {
    pub changed_docs: Vec<i64>,
    pub removed_docs: Vec<i64>,
    /// A background scan is still running.
    pub indexing: bool,
    /// The filesystem watch is alive. False means the UI must show "not live".
    pub watching: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct VaultStatus {
    pub doc_count: i64,
    pub indexing: bool,
    /// The index was discarded and rebuilt — a full scan is running.
    pub rebuilt: bool,
}

struct OpenVault {
    root: PathBuf,
    conn: Connection,
    watch: Option<VaultWatch>,
}

/// The one open vault, guarded. Held as Tauri managed state.
#[derive(Default)]
pub struct VaultHandle(Arc<Mutex<Option<OpenVault>>>);

fn locked<T>(
    handle: &VaultHandle,
    run: impl FnOnce(&mut OpenVault) -> Result<T, String>,
) -> Result<T, String> {
    let mut guard = handle.0.lock().map_err(|e| e.to_string())?;
    let vault = guard
        .as_mut()
        .ok_or_else(|| "no vault is open".to_string())?;
    run(vault)
}

fn emit_delta(app: &AppHandle, changed: Vec<i64>, removed: Vec<i64>, indexing: bool) {
    let _ = app.emit(
        DELTA_EVENT,
        CortexDelta {
            changed_docs: changed,
            removed_docs: removed,
            indexing,
            watching: true,
        },
    );
}

/// Open (or re-point) the vault: serve the existing index immediately, then
/// scan in the background and start watching.
#[tauri::command]
pub async fn cortex_open_vault(
    path: String,
    ignores: Option<Vec<String>>,
    app: AppHandle,
    state: State<'_, VaultHandle>,
) -> Result<VaultStatus, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("cortex vault not found: {path}"));
    }
    // Settings win; `default_ignores()` is only the fallback.
    let ignores = ignores
        .filter(|list| !list.is_empty())
        .unwrap_or_else(default_ignores);

    let (conn, rebuilt) = open_index(&root).map_err(String::from)?;
    let doc_count: i64 = conn
        .query_row("SELECT count(*) FROM doc", [], |r| r.get(0))
        .unwrap_or(0);

    {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        *guard = Some(OpenVault {
            root: root.clone(),
            conn,
            watch: None,
        });
    }

    // Background scan: the tree is already serveable from the index above.
    let scan_handle = state.0.clone();
    let scan_app = app.clone();
    let scan_root = root.clone();
    let scan_ignores = ignores.clone();
    std::thread::spawn(move || {
        let mut batches: Vec<(Vec<i64>, Vec<i64>)> = Vec::new();
        let completed = {
            let Ok(mut guard) = scan_handle.lock() else {
                return;
            };
            let Some(vault) = guard.as_mut() else {
                return;
            };
            scan_vault(&mut vault.conn, &scan_root, &scan_ignores, &mut |outcome| {
                batches.push((outcome.changed_docs.clone(), outcome.removed_docs.clone()));
            })
            .is_ok()
        };
        for (changed, removed) in batches {
            emit_delta(&scan_app, changed, removed, true);
        }
        if completed {
            emit_delta(&scan_app, Vec::new(), Vec::new(), false);
        }
    });

    // Live watch. Failure is reported through the delta's `watching` flag.
    let watch_handle = state.0.clone();
    let watch_app = app.clone();
    let watch_root = root.clone();
    let started = watcher::watch(&root, ignores, move |paths| {
        let Ok(mut guard) = watch_handle.lock() else {
            return;
        };
        let Some(vault) = guard.as_mut() else {
            return;
        };
        match scan_paths(&mut vault.conn, &watch_root, &paths) {
            Ok(outcome) => {
                let _ = watch_app.emit(
                    DELTA_EVENT,
                    CortexDelta {
                        changed_docs: outcome.changed_docs,
                        removed_docs: outcome.removed_docs,
                        indexing: false,
                        watching: true,
                    },
                );
            }
            Err(error) => tracing::warn!("cortex reindex failed: {error}"),
        }
    });

    match started {
        Ok(debouncer) => {
            if let Ok(mut guard) = state.0.lock() {
                if let Some(vault) = guard.as_mut() {
                    vault.watch = Some(debouncer);
                }
            }
        }
        Err(error) => {
            tracing::warn!("cortex watch failed: {error}");
            let _ = app.emit(
                DELTA_EVENT,
                CortexDelta {
                    changed_docs: Vec::new(),
                    removed_docs: Vec::new(),
                    indexing: false,
                    watching: false,
                },
            );
        }
    }

    Ok(VaultStatus {
        doc_count,
        indexing: true,
        rebuilt,
    })
}

#[tauri::command]
pub async fn cortex_tree(
    folder_id: Option<i64>,
    state: State<'_, VaultHandle>,
) -> Result<Vec<TreeEntry>, String> {
    locked(&state, |vault| {
        tree_children(&vault.conn, folder_id).map_err(String::from)
    })
}

#[tauri::command]
pub async fn cortex_doc_meta(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<DocMeta, String> {
    locked(&state, |vault| {
        query_doc_meta(&vault.conn, doc_id).map_err(String::from)
    })
}

/// The full ancestor `FolderId` chain of a document's own folder, outermost
/// first — every id the sidebar must expand to reveal the document. See
/// `queries::doc_ancestors`'s doc comment for why this is untrimmed, unlike
/// `cortex_doc_meta`'s breadcrumb.
#[tauri::command]
pub async fn cortex_doc_ancestors(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<Vec<i64>, String> {
    locked(&state, |vault| {
        query_doc_ancestors(&vault.conn, doc_id).map_err(String::from)
    })
}

#[tauri::command]
pub async fn cortex_doc_content(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<String, String> {
    locked(&state, |vault| {
        let rel = doc_rel_path(&vault.conn, doc_id).map_err(String::from)?;
        // Reading is scoped to the vault: rel_path came out of the index, which
        // only ever stored paths produced by stripping the vault root.
        std::fs::read_to_string(vault.root.join(&rel)).map_err(|e| format!("read {rel}: {e}"))
    })
}

#[tauri::command]
pub async fn cortex_backlinks(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<Vec<Backlink>, String> {
    locked(&state, |vault| {
        query_backlinks(&vault.conn, doc_id).map_err(String::from)
    })
}

#[tauri::command]
pub async fn cortex_resolve_link(
    from_doc: i64,
    target: String,
    state: State<'_, VaultHandle>,
) -> Result<Option<i64>, String> {
    locked(&state, |vault| {
        resolve_one_link(&vault.conn, from_doc, &target).map_err(String::from)
    })
}

/// Every document's identity, tags and resolved outbound links — the input
/// the Brain graph projects itself from, straight out of the index. Never
/// document bodies: that would make this command as expensive as the full
/// vault re-read it replaces.
#[tauri::command]
pub async fn cortex_graph_nodes(state: State<'_, VaultHandle>) -> Result<Vec<GraphNode>, String> {
    locked(&state, |vault| {
        query_graph_nodes(&vault.conn).map_err(String::from)
    })
}

#[tauri::command]
pub async fn cortex_close_vault(state: State<'_, VaultHandle>) -> Result<(), String> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    *guard = None; // drops the watcher and closes the connection
    Ok(())
}
