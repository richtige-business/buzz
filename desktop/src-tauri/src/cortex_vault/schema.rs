//! The index is a disposable mirror of vault metadata. Any doubt about its
//! integrity is resolved by deleting it — the vault is the truth.

use std::path::{Path, PathBuf};

use rusqlite::Connection;

use super::VaultError;

/// Bump on any DDL change. A mismatch rebuilds rather than migrates.
pub const SCHEMA_VERSION: i64 = 1;

const DDL: &str = r#"
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE folder (
  id          INTEGER PRIMARY KEY,
  parent_id   INTEGER REFERENCES folder(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  brain_kind  TEXT NOT NULL,
  anchor_doc  INTEGER,
  title       TEXT NOT NULL
);
CREATE INDEX folder_parent ON folder(parent_id);

CREATE TABLE doc (
  id          INTEGER PRIMARY KEY,
  folder_id   INTEGER NOT NULL REFERENCES folder(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL,
  title       TEXT NOT NULL,
  mtime_ms    INTEGER NOT NULL,
  size_bytes  INTEGER NOT NULL,
  is_anchor   INTEGER NOT NULL,
  parse_error TEXT
);
CREATE INDEX doc_folder ON doc(folder_id);
CREATE INDEX doc_slug   ON doc(slug);

CREATE TABLE link (
  from_doc    INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  to_doc      INTEGER REFERENCES doc(id) ON DELETE SET NULL,
  target_raw  TEXT NOT NULL,
  anchor      TEXT,
  alias       TEXT,
  line        INTEGER NOT NULL
);
CREATE INDEX link_from ON link(from_doc);
CREATE INDEX link_to   ON link(to_doc);

CREATE TABLE tag (
  doc_id INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  tag    TEXT NOT NULL
);
CREATE INDEX tag_doc  ON tag(doc_id);
CREATE INDEX tag_name ON tag(tag);

CREATE TABLE heading (
  doc_id INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  level  INTEGER NOT NULL,
  text   TEXT NOT NULL,
  line   INTEGER NOT NULL
);
CREATE INDEX heading_doc ON heading(doc_id);

CREATE VIRTUAL TABLE doc_fts USING fts5(title, body, doc_id UNINDEXED);
"#;

/// Where the index lives for a given vault.
pub fn index_path(vault_root: &Path) -> PathBuf {
    vault_root.join(".buzz").join("cortex-index.db")
}

fn stored_version(conn: &Connection) -> Option<i64> {
    conn.query_row(
        "SELECT value FROM meta WHERE key = 'schema_version'",
        [],
        |row| row.get::<_, String>(0),
    )
    .ok()?
    .parse()
    .ok()
}

fn create(path: &Path) -> Result<Connection, VaultError> {
    let conn = Connection::open(path)?;
    conn.execute_batch(&format!(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;
         BEGIN;
         {DDL}
         INSERT INTO meta (key, value) VALUES ('schema_version', '{SCHEMA_VERSION}');
         COMMIT;"
    ))?;
    Ok(conn)
}

/// Open the index for a vault, rebuilding it whenever it cannot be trusted.
///
/// Returns the connection and whether a rebuild happened — a rebuild means the
/// caller must run a full scan rather than an incremental one.
pub fn open_index(vault_root: &Path) -> Result<(Connection, bool), VaultError> {
    let path = index_path(vault_root);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    if path.exists() {
        let usable = Connection::open(&path).ok().and_then(|conn| {
            let version = stored_version(&conn)?;
            (version == SCHEMA_VERSION).then_some(conn)
        });
        if let Some(conn) = usable {
            conn.execute_batch("PRAGMA foreign_keys = ON;")?;
            return Ok((conn, false));
        }
        // Unreadable, wrong version, or corrupt: start over. WAL sidecars go too.
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::remove_file(path.with_extension("db-wal"));
        let _ = std::fs::remove_file(path.with_extension("db-shm"));
    }

    Ok((create(&path)?, true))
}
