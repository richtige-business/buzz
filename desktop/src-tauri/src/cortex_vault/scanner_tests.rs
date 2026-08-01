use std::fs;
use std::path::Path;

use tempfile::tempdir;

use super::scanner::*;
use super::schema::open_index;

fn vault_with(files: &[(&str, &str)]) -> tempfile::TempDir {
    let dir = tempdir().expect("tempdir");
    for (rel, content) in files {
        let full = dir.path().join(rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).expect("mkdir");
        }
        fs::write(full, content).expect("write");
    }
    dir
}

fn scan(root: &Path) -> (rusqlite::Connection, ScanOutcome) {
    let (mut conn, _) = open_index(root).expect("open");
    let ignores = default_ignores();
    let outcome = scan_vault(&mut conn, root, &ignores, &mut |_| {}).expect("scan");
    (conn, outcome)
}

#[test]
fn indexes_every_markdown_file_and_ignores_the_rest() {
    let vault = vault_with(&[
        ("a.md", "# A\n"),
        ("notes/b.md", "# B\n"),
        ("notes/deep/c.md", "# C\n"),
        ("notes/pic.png", "not markdown"),
        ("readme.txt", "not markdown"),
    ]);
    let (conn, outcome) = scan(vault.path());
    assert_eq!(outcome.scanned, 3);

    let count: i64 = conn
        .query_row("SELECT count(*) FROM doc", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 3);
}

#[test]
fn skips_ignored_subtrees_and_the_index_directory() {
    let vault = vault_with(&[
        ("keep.md", "# Keep\n"),
        ("node_modules/pkg/readme.md", "# No\n"),
        ("archive/old.md", "# No\n"),
        (".obsidian/config.md", "# No\n"),
        (".git/notes.md", "# No\n"),
    ]);
    let (conn, outcome) = scan(vault.path());
    assert_eq!(outcome.scanned, 1);

    let titles: Vec<String> = conn
        .prepare("SELECT title FROM doc")
        .expect("prepare")
        .query_map([], |r| r.get(0))
        .expect("query")
        .collect::<Result<_, _>>()
        .expect("collect");
    assert_eq!(titles, vec!["Keep"]);
}

#[test]
fn a_second_scan_reparses_nothing_when_nothing_changed() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    let second = scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.scanned, 0, "unchanged files must not be re-read");
    assert_eq!(second.skipped, 2);
}

#[test]
fn a_changed_file_is_the_only_one_reparsed() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    // Change the size so a coarse mtime cannot hide the edit.
    fs::write(vault.path().join("a.md"), "# A changed and longer\n").expect("rewrite");
    let second = scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.scanned, 1);
    assert_eq!(second.changed_docs.len(), 1);

    let title: String = conn
        .query_row("SELECT title FROM doc WHERE rel_path = 'a.md'", [], |r| {
            r.get(0)
        })
        .expect("title");
    assert_eq!(title, "A changed and longer");
}

#[test]
fn a_deleted_file_is_removed_from_the_index() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    fs::remove_file(vault.path().join("b.md")).expect("delete");
    let second = scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.removed_docs.len(), 1);

    let count: i64 = conn
        .query_row("SELECT count(*) FROM doc", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 1);
}

#[test]
fn scan_paths_touches_only_the_named_files() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| {}).expect("first");

    fs::write(vault.path().join("a.md"), "# A2\n").expect("rewrite");
    fs::write(vault.path().join("b.md"), "# B2\n").expect("rewrite");
    let outcome = scan_paths(&mut conn, vault.path(), &["a.md".to_string()]).expect("targeted");
    assert_eq!(outcome.changed_docs.len(), 1);

    let b_title: String = conn
        .query_row("SELECT title FROM doc WHERE rel_path = 'b.md'", [], |r| {
            r.get(0)
        })
        .expect("title");
    assert_eq!(b_title, "B", "an unnamed file must not be touched");
}

#[test]
fn scan_paths_removes_files_that_no_longer_exist() {
    let vault = vault_with(&[("a.md", "# A\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| {}).expect("first");

    fs::remove_file(vault.path().join("a.md")).expect("delete");
    let outcome = scan_paths(&mut conn, vault.path(), &["a.md".to_string()]).expect("targeted");
    assert_eq!(outcome.removed_docs.len(), 1);
}

#[test]
fn an_unreadable_file_does_not_abort_the_scan() {
    let vault = vault_with(&[("good.md", "# Good\n"), ("bad.md", "# Bad\n")]);
    // Invalid UTF-8 bytes stand in for an unreadable document.
    fs::write(vault.path().join("bad.md"), [0xff, 0xfe, 0xfd]).expect("write bytes");

    let (conn, outcome) = scan(vault.path());
    assert!(outcome.scanned >= 1, "the good file still indexed");
    let count: i64 = conn
        .query_row("SELECT count(*) FROM doc WHERE title = 'Good'", [], |r| {
            r.get(0)
        })
        .expect("count");
    assert_eq!(count, 1);
}

#[test]
fn batches_report_progress_while_scanning() {
    let files: Vec<(String, String)> = (0..(BATCH_SIZE + 5))
        .map(|n| (format!("note-{n}.md"), format!("# Note {n}\n")))
        .collect();
    let refs: Vec<(&str, &str)> = files
        .iter()
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    let vault = vault_with(&refs);

    let (mut conn, _) = open_index(vault.path()).expect("open");
    let mut batches = 0usize;
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| {
        batches += 1
    })
    .expect("scan");
    assert!(
        batches >= 2,
        "a vault larger than one batch must report progress"
    );
}
