// Tests for commands/cortex.rs — the pure `read_cortex_files` vault walker.
// No Tauri, no relay: exercise the filesystem walk over a temp vault.

use super::*;
use std::fs;
use tempfile::tempdir;

/// Build a temp vault:
///   root/a.md            "alpha"
///   root/notes/b.md      "bravo"
///   root/notes/deep/c.md "charlie"
///   root/ignore.txt      "nope"        (non-markdown → excluded)
///   root/notes/pic.png   (bytes)       (non-markdown → excluded)
fn make_vault() -> tempfile::TempDir {
    let dir = tempdir().expect("tempdir");
    let root = dir.path();
    fs::create_dir_all(root.join("notes/deep")).expect("mkdirs");
    fs::write(root.join("a.md"), "alpha").expect("a.md");
    fs::write(root.join("notes/b.md"), "bravo").expect("b.md");
    fs::write(root.join("notes/deep/c.md"), "charlie").expect("c.md");
    fs::write(root.join("ignore.txt"), "nope").expect("ignore.txt");
    fs::write(root.join("notes/pic.png"), [0u8, 1, 2, 3]).expect("pic.png");
    dir
}

#[test]
fn reads_nested_markdown_with_content() {
    let vault = make_vault();
    let files = read_cortex_files(vault.path()).expect("read ok");

    let get = |p: &str| {
        files
            .iter()
            .find(|f| f.path == p)
            .map(|f| f.content.as_str())
    };
    assert_eq!(get("a.md"), Some("alpha"));
    assert_eq!(get("notes/b.md"), Some("bravo"));
    assert_eq!(get("notes/deep/c.md"), Some("charlie"));
}

#[test]
fn ignores_non_markdown_files() {
    let vault = make_vault();
    let files = read_cortex_files(vault.path()).expect("read ok");

    assert_eq!(files.len(), 3, "only the three .md files, got: {files:?}");
    assert!(files.iter().all(|f| f.path.ends_with(".md")));
}

#[test]
fn paths_are_root_relative_forward_slash() {
    let vault = make_vault();
    let files = read_cortex_files(vault.path()).expect("read ok");

    // No absolute paths, no leading slash, forward slashes only.
    for f in &files {
        assert!(!f.path.starts_with('/'), "not root-relative: {}", f.path);
        assert!(!f.path.contains('\\'), "backslash in path: {}", f.path);
    }
    assert!(files.iter().any(|f| f.path == "notes/deep/c.md"));
}

#[test]
fn missing_directory_is_an_error() {
    let missing = std::path::Path::new("/no/such/cortex/vault/xyz");
    assert!(read_cortex_files(missing).is_err());
}

#[test]
fn import_preserves_markdown_and_frontmatter_byte_for_byte() {
    let vault = tempdir().expect("tempdir");
    let content = "---\r\ntitle: \"Keep: exact\"\r\ntags: [one, two]\r\n---\r\n# Body  \r\n";
    fs::write(vault.path().join("exact.md"), content).expect("exact.md");

    let result = import_cortex_vault(vault.path()).expect("import ok");

    assert_eq!(result.file_count, 1);
    assert_eq!(result.files[0].content.as_bytes(), content.as_bytes());
}

#[test]
fn import_returns_a_canonical_source_path_and_file_count() {
    let vault = make_vault();

    let result = import_cortex_vault(vault.path()).expect("import ok");

    assert_eq!(
        result.source_path,
        vault.path().canonicalize().expect("path")
    );
    assert_eq!(result.file_count, result.files.len());
    assert_eq!(result.file_count, 3);
}

#[test]
fn import_rejects_an_empty_path_and_a_regular_file() {
    let vault = tempdir().expect("tempdir");
    let file = vault.path().join("not-a-vault.md");
    fs::write(&file, "content").expect("file");

    assert!(import_cortex_vault(std::path::Path::new("")).is_err());
    assert!(import_cortex_vault(&file).is_err());
}

#[test]
fn resolve_in_vault_accepts_a_simple_relative_path() {
    let v = std::path::Path::new("/vault");
    assert_eq!(
        resolve_in_vault(v, "brains/a.md").unwrap(),
        std::path::Path::new("/vault/brains/a.md")
    );
}

#[test]
fn resolve_in_vault_rejects_parent_escape() {
    let v = std::path::Path::new("/vault");
    assert!(resolve_in_vault(v, "../secret.md").is_err());
    assert!(resolve_in_vault(v, "brains/../../etc/passwd").is_err());
}

#[test]
fn resolve_in_vault_rejects_absolute_paths() {
    let v = std::path::Path::new("/vault");
    assert!(resolve_in_vault(v, "/etc/passwd").is_err());
}

#[test]
fn resolve_in_vault_rejects_empty() {
    assert!(resolve_in_vault(std::path::Path::new("/vault"), "").is_err());
}

#[test]
fn relay_note_becomes_a_frontmattered_cortex_file() {
    let f = relay_brain_cortex_file(
        "deins-vision",
        &["deins".to_string(), "vision".to_string()],
        "# Deins\n\nbody",
    );
    // Keyed under relay/ so it never collides with an on-disk note path.
    assert_eq!(f.path, "relay/deins-vision.md");
    // Frontmatter must exist (the extractor skips files without it) and carry the
    // t-tags as topic facet values.
    assert!(
        f.content.starts_with("---\n"),
        "no frontmatter: {}",
        f.content
    );
    assert!(f.content.contains("tags: [deins, vision]"));
    assert!(f.content.contains("# Deins"));
}
