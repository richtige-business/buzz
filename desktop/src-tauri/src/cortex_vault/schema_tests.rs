use tempfile::tempdir;

use super::schema::*;

#[test]
fn creates_the_index_beside_the_vault_and_reports_a_rebuild() {
    let vault = tempdir().expect("tempdir");
    let (conn, rebuilt) = open_index(vault.path()).expect("open");
    assert!(rebuilt, "a fresh index counts as a rebuild");
    assert!(index_path(vault.path()).exists());

    let version: i64 = conn
        .query_row(
            "SELECT value FROM meta WHERE key = 'schema_version'",
            [],
            |r| r.get::<_, String>(0),
        )
        .expect("version row")
        .parse()
        .expect("numeric version");
    assert_eq!(version, SCHEMA_VERSION);
}

#[test]
fn reopening_an_intact_index_does_not_rebuild() {
    let vault = tempdir().expect("tempdir");
    {
        let (conn, _) = open_index(vault.path()).expect("first open");
        conn.execute(
            "INSERT INTO folder (id, parent_id, rel_path, name, brain_kind, title)
             VALUES (1, NULL, '', 'root', 'plain', 'Root')",
            [],
        )
        .expect("seed folder");
    }
    let (conn, rebuilt) = open_index(vault.path()).expect("second open");
    assert!(!rebuilt, "an intact index must survive");
    let count: i64 = conn
        .query_row("SELECT count(*) FROM folder", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 1, "seeded data must still be there");
}

#[test]
fn a_stale_schema_version_forces_a_rebuild() {
    let vault = tempdir().expect("tempdir");
    {
        let (conn, _) = open_index(vault.path()).expect("first open");
        conn.execute(
            "UPDATE meta SET value = '0' WHERE key = 'schema_version'",
            [],
        )
        .expect("downgrade");
        conn.execute(
            "INSERT INTO folder (id, parent_id, rel_path, name, brain_kind, title)
             VALUES (1, NULL, '', 'root', 'plain', 'Root')",
            [],
        )
        .expect("seed folder");
    }
    let (conn, rebuilt) = open_index(vault.path()).expect("second open");
    assert!(rebuilt, "a version mismatch must rebuild");
    let count: i64 = conn
        .query_row("SELECT count(*) FROM folder", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 0, "rebuild discards old rows");
}

#[test]
fn a_corrupt_index_file_rebuilds_instead_of_failing() {
    let vault = tempdir().expect("tempdir");
    std::fs::create_dir_all(vault.path().join(".buzz")).expect("mkdir");
    std::fs::write(index_path(vault.path()), b"this is not a database").expect("corrupt");

    let (_conn, rebuilt) = open_index(vault.path()).expect("open must recover");
    assert!(rebuilt);
}

#[test]
fn fts5_is_available_in_the_bundled_sqlite() {
    let vault = tempdir().expect("tempdir");
    let (conn, _) = open_index(vault.path()).expect("open");
    conn.execute(
        "INSERT INTO doc_fts (title, body, doc_id) VALUES ('Vision', 'the long view', 1)",
        [],
    )
    .expect("fts insert");
    let hits: i64 = conn
        .query_row(
            "SELECT count(*) FROM doc_fts WHERE doc_fts MATCH 'long'",
            [],
            |r| r.get(0),
        )
        .expect("fts query");
    assert_eq!(hits, 1);
}
