//! Scanning a real vault, end to end.
//!
//! Ignored by default: it needs a vault on disk that CI does not have. Run it
//! against your own Cortex to prove the index works on real data and to get a
//! cold-index build time that fixtures cannot give you:
//!
//! ```bash
//! CORTEX_VAULT=~/Desktop/Deins/cortex cargo test --manifest-path \
//!   desktop/src-tauri/Cargo.toml cortex_vault::real_vault -- --ignored --nocapture
//! ```
//!
//! The vault is only read. The index is built in a temp directory, never in
//! the vault itself, so running this leaves no trace behind.

use std::path::{Path, PathBuf};
use std::time::Instant;

use super::queries::{doc_meta, tree_children};
use super::scanner::{default_ignores, scan_vault};
use super::schema::open_index;

fn vault_from_env() -> Option<PathBuf> {
    let raw = std::env::var("CORTEX_VAULT").ok()?;
    let expanded = match raw.strip_prefix("~/") {
        Some(rest) => dirs::home_dir()?.join(rest),
        None => PathBuf::from(raw),
    };
    expanded.is_dir().then_some(expanded)
}

/// Index into a temp directory so the real vault stays byte-identical.
fn open_scratch_index(vault: &Path) -> (tempfile::TempDir, rusqlite::Connection) {
    let scratch = tempfile::tempdir().expect("tempdir");
    let (conn, rebuilt) = open_index(scratch.path()).expect("open index");
    assert!(rebuilt, "a fresh scratch index is always a rebuild");
    let _ = vault;
    (scratch, conn)
}

#[test]
#[ignore = "needs a real vault; set CORTEX_VAULT"]
fn indexes_a_real_vault_and_reports_timings() {
    let Some(vault) = vault_from_env() else {
        panic!("set CORTEX_VAULT to a vault directory");
    };
    let (_scratch, mut conn) = open_scratch_index(&vault);
    let ignores = default_ignores();

    let cold = Instant::now();
    let first = scan_vault(&mut conn, &vault, &ignores, &mut |_| {}).expect("cold scan");
    let cold_ms = cold.elapsed().as_millis();

    let warm = Instant::now();
    let second = scan_vault(&mut conn, &vault, &ignores, &mut |_| {}).expect("warm scan");
    let warm_ms = warm.elapsed().as_millis();

    let tree = Instant::now();
    let roots = tree_children(&conn, None).expect("root tree");
    let tree_ms = tree.elapsed().as_millis();

    println!("vault:            {}", vault.display());
    println!("documents:        {}", first.scanned);
    println!("cold index build: {cold_ms} ms");
    println!(
        "warm rescan:      {warm_ms} ms ({} reparsed)",
        second.scanned
    );
    println!("root tree query:  {tree_ms} ms ({} entries)", roots.len());

    assert!(first.scanned > 0, "the vault indexed no documents");
    assert_eq!(
        second.scanned, 0,
        "a warm rescan must reparse nothing — stat-based skipping is broken"
    );
    assert!(!roots.is_empty(), "the root tree came back empty");
}

#[test]
#[ignore = "needs a real vault; set CORTEX_VAULT"]
fn every_real_document_has_a_title_and_a_path_free_breadcrumb() {
    let Some(vault) = vault_from_env() else {
        panic!("set CORTEX_VAULT to a vault directory");
    };
    let (_scratch, mut conn) = open_scratch_index(&vault);
    scan_vault(&mut conn, &vault, &default_ignores(), &mut |_| {}).expect("scan");

    let ids: Vec<i64> = conn
        .prepare("SELECT id FROM doc")
        .expect("prepare")
        .query_map([], |r| r.get(0))
        .expect("query")
        .collect::<Result<_, _>>()
        .expect("collect");

    let mut defects = Vec::new();
    for id in &ids {
        let meta = doc_meta(&conn, *id).expect("meta");
        if meta.title.trim().is_empty() {
            defects.push(format!("doc {id} has an empty title"));
        }
        for part in &meta.breadcrumb {
            if part.contains('/') || part.ends_with(".md") {
                defects.push(format!("doc {id} breadcrumb leaks a path: {part}"));
            }
        }
    }

    let broken: i64 = conn
        .query_row(
            "SELECT count(*) FROM doc WHERE parse_error IS NOT NULL",
            [],
            |r| r.get(0),
        )
        .expect("count");
    println!("documents:     {}", ids.len());
    println!("parse errors:  {broken}");

    assert!(defects.is_empty(), "{defects:#?}");
}
