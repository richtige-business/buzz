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

#[test]
fn creates_sidebar_entries_inside_the_vault() {
    let vault = tempdir().expect("tempdir");
    fs::create_dir_all(vault.path().join("agents")).expect("agents");

    let note = create_cortex_markdown_file(vault.path(), "agents", "New Plan").expect("note");
    let folder = create_cortex_directory(vault.path(), "agents", "New Folder").expect("folder");
    let brain = create_cortex_sub_brain_files(vault.path(), "agents", "Planning").expect("brain");
    let top_level_brain = create_cortex_brain_files(vault.path(), "Research").expect("Brain");

    assert_eq!(note, "agents/New Plan.md");
    assert_eq!(folder, "agents/New Folder");
    assert!(vault
        .path()
        .join("agents/New Folder/.brain-folder.md")
        .is_file());
    assert_eq!(brain.folder_path, "agents/Planning-brain");
    assert_eq!(brain.anchor_path, "agents/Planning-brain/Planning-brain.md");
    assert_eq!(top_level_brain.folder_path, "Research-brain");
    assert_eq!(
        top_level_brain.anchor_path,
        "Research-brain/Research-brain.md"
    );
    assert!(vault.path().join(&brain.anchor_path).is_file());
    let log = fs::read_to_string(vault.path().join("agents/Planning-brain/log.md"))
        .expect("Sub-Brain log");
    assert!(log.contains("setup | Planning sub-brain created"));
    assert!(log.contains("Summary: scaffolded Planning-brain (anchor + standard folders)."));
    for child in ["concepts", "entities", "sources", "syntheses", "projects"] {
        assert!(vault
            .path()
            .join(format!("agents/Planning-brain/{child}/.brain-folder.md"))
            .is_file());
    }
}

#[test]
fn mutation_paths_cannot_escape_through_parent_segments_or_symlinks() {
    let vault = tempdir().expect("tempdir");
    let outside = tempdir().expect("outside");
    fs::create_dir_all(vault.path().join("agents")).expect("agents");

    assert!(create_cortex_markdown_file(vault.path(), "../", "escape").is_err());

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(outside.path(), vault.path().join("linked")).expect("symlink");
        assert!(create_cortex_markdown_file(vault.path(), "linked", "escape").is_err());
        assert!(!outside.path().join("escape.md").exists());
    }
}

#[test]
fn deleting_a_sub_brain_is_a_recoverable_move_to_brain_trash() {
    let vault = tempdir().expect("tempdir");
    fs::create_dir_all(vault.path().join("agents/old-brain")).expect("brain");
    fs::write(vault.path().join("agents/old-brain/old-brain.md"), "# Old").expect("anchor");

    let trashed = trash_cortex_directory(vault.path(), "agents/old-brain").expect("trash");

    assert!(!vault.path().join("agents/old-brain").exists());
    assert!(vault.path().join(&trashed).join("old-brain.md").is_file());
    assert!(trashed.starts_with(".brain-trash/"));
    assert!(trash_cortex_directory(vault.path(), "").is_err());
    assert!(trash_cortex_directory(vault.path(), ".brain-trash").is_err());
}

#[test]
fn brain_trash_cannot_escape_through_a_symlink() {
    let vault = tempdir().expect("tempdir");
    let outside = tempdir().expect("outside");
    fs::create_dir_all(vault.path().join("agents/private-brain")).expect("brain");

    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(outside.path(), vault.path().join(".brain-trash"))
            .expect("trash symlink");

        assert!(trash_cortex_directory(vault.path(), "agents/private-brain").is_err());
        assert!(vault.path().join("agents/private-brain").is_dir());
        assert_eq!(
            fs::read_dir(outside.path())
                .expect("outside listing")
                .count(),
            0
        );
    }
}

#[test]
fn vault_reader_hides_brain_trash() {
    let vault = tempdir().expect("tempdir");
    fs::create_dir_all(vault.path().join("empty")).expect("empty");
    fs::write(vault.path().join("empty/.brain-folder.md"), "").expect("marker");
    fs::create_dir_all(vault.path().join(".brain-trash/deleted")).expect("trash");
    fs::write(
        vault.path().join(".brain-trash/deleted/private.md"),
        "secret",
    )
    .expect("private");
    fs::write(vault.path().join("visible.md"), "visible").expect("visible");

    let files = read_cortex_files(vault.path()).expect("read");
    assert_eq!(
        files,
        vec![
            CortexFile {
                path: "empty/.brain-folder.md".to_string(),
                content: String::new(),
            },
            CortexFile {
                path: "visible.md".to_string(),
                content: "visible".to_string(),
            },
        ]
    );
}
