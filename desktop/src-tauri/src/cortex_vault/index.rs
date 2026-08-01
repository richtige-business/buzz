//! Writing into the index. Every write is scoped to one document or one
//! folder chain — nothing here ever touches the whole vault.

use rusqlite::{params, Connection, OptionalExtension};

use super::parser::{humanize_basename, parse_markdown};
use super::VaultError;

pub type DocId = i64;
pub type FolderId = i64;

/// One document as handed to the index: its identity, its stat, its bytes.
pub struct DocInput {
    /// Vault-relative, forward slashes, no leading slash.
    pub rel_path: String,
    pub mtime_ms: i64,
    pub size_bytes: i64,
    pub source: String,
}

/// The filenames that make a folder a brain.
fn is_anchor_name(folder_name: &str, file_name: &str) -> bool {
    let file = file_name.to_lowercase();
    if file == "index.md" {
        return true;
    }
    let folder = folder_name.to_lowercase();
    file == format!("{folder}.md") || file == format!("{folder}-brain.md")
}

fn dir_of(rel_path: &str) -> &str {
    match rel_path.rfind('/') {
        Some(at) => &rel_path[..at],
        None => "",
    }
}

fn base_of(rel_path: &str) -> &str {
    match rel_path.rfind('/') {
        Some(at) => &rel_path[at + 1..],
        None => rel_path,
    }
}

/// The vault root is always the folder with `rel_path = ''`.
fn ensure_root(conn: &Connection) -> Result<FolderId, VaultError> {
    let root: Option<FolderId> = conn
        .query_row("SELECT id FROM folder WHERE rel_path = ''", [], |r| {
            r.get(0)
        })
        .optional()?;
    if let Some(id) = root {
        return Ok(id);
    }
    conn.execute(
        "INSERT INTO folder (parent_id, rel_path, name, brain_kind, title)
         VALUES (NULL, '', '', 'plain', 'Cortex')",
        [],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Create every folder on the way to `rel_dir`, returning the deepest id.
/// Idempotent: existing rows are reused, never duplicated.
pub fn ensure_folder_chain(conn: &Connection, rel_dir: &str) -> Result<FolderId, VaultError> {
    let mut parent = ensure_root(conn)?;
    let mut walked = String::new();

    for part in rel_dir.split('/').filter(|p| !p.is_empty()) {
        walked = if walked.is_empty() {
            part.to_string()
        } else {
            format!("{walked}/{part}")
        };
        let existing: Option<FolderId> = conn
            .query_row(
                "SELECT id FROM folder WHERE rel_path = ?1",
                [&walked],
                |r| r.get(0),
            )
            .optional()?;
        parent = match existing {
            Some(id) => id,
            None => {
                conn.execute(
                    "INSERT INTO folder (parent_id, rel_path, name, brain_kind, title)
                     VALUES (?1, ?2, ?3, 'plain', ?4)",
                    params![parent, &walked, part, humanize_basename(part)],
                )?;
                conn.last_insert_rowid()
            }
        };
    }

    Ok(parent)
}

/// Index one document, replacing only its own rows. The `doc.id` is stable
/// across reindexes so an open tab survives an edit.
pub fn upsert_doc(conn: &Connection, input: &DocInput) -> Result<DocId, VaultError> {
    let parsed = parse_markdown(&input.source);
    let dir = dir_of(&input.rel_path);
    let file_name = base_of(&input.rel_path);
    let stem = file_name.strip_suffix(".md").unwrap_or(file_name);
    let folder_id = ensure_folder_chain(conn, dir)?;
    let folder_name = base_of(dir);
    let title = parsed
        .title
        .clone()
        .unwrap_or_else(|| humanize_basename(stem));
    let is_anchor = i64::from(is_anchor_name(folder_name, file_name) && !dir.is_empty());

    let existing: Option<DocId> = conn
        .query_row(
            "SELECT id FROM doc WHERE rel_path = ?1",
            [&input.rel_path],
            |r| r.get(0),
        )
        .optional()?;

    let doc_id = match existing {
        Some(id) => {
            conn.execute(
                "UPDATE doc SET folder_id = ?2, slug = ?3, title = ?4, mtime_ms = ?5,
                                size_bytes = ?6, is_anchor = ?7, parse_error = ?8
                 WHERE id = ?1",
                params![
                    id,
                    folder_id,
                    stem.to_lowercase(),
                    &title,
                    input.mtime_ms,
                    input.size_bytes,
                    is_anchor,
                    parsed.error.as_deref()
                ],
            )?;
            conn.execute("DELETE FROM link WHERE from_doc = ?1", [id])?;
            conn.execute("DELETE FROM tag WHERE doc_id = ?1", [id])?;
            conn.execute("DELETE FROM heading WHERE doc_id = ?1", [id])?;
            conn.execute("DELETE FROM doc_fts WHERE doc_id = ?1", [id])?;
            id
        }
        None => {
            conn.execute(
                "INSERT INTO doc (folder_id, rel_path, slug, title, mtime_ms,
                                  size_bytes, is_anchor, parse_error)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    folder_id,
                    &input.rel_path,
                    stem.to_lowercase(),
                    &title,
                    input.mtime_ms,
                    input.size_bytes,
                    is_anchor,
                    parsed.error.as_deref()
                ],
            )?;
            conn.last_insert_rowid()
        }
    };

    for link in &parsed.links {
        conn.execute(
            "INSERT INTO link (from_doc, to_doc, target_raw, anchor, alias, line)
             VALUES (?1, NULL, ?2, ?3, ?4, ?5)",
            params![
                doc_id,
                &link.target,
                link.anchor.as_deref(),
                link.alias.as_deref(),
                link.line
            ],
        )?;
    }
    for tag in &parsed.tags {
        conn.execute(
            "INSERT INTO tag (doc_id, tag) VALUES (?1, ?2)",
            params![doc_id, tag],
        )?;
    }
    for heading in &parsed.headings {
        conn.execute(
            "INSERT INTO heading (doc_id, level, text, line) VALUES (?1, ?2, ?3, ?4)",
            params![doc_id, heading.level, &heading.text, heading.line],
        )?;
    }
    conn.execute(
        "INSERT INTO doc_fts (title, body, doc_id) VALUES (?1, ?2, ?3)",
        params![&title, &parsed.body, doc_id],
    )?;

    Ok(doc_id)
}

/// Drop a document. Cascades clear links, tags, and headings; FTS is explicit.
pub fn remove_doc(conn: &Connection, rel_path: &str) -> Result<Option<DocId>, VaultError> {
    let existing: Option<DocId> = conn
        .query_row("SELECT id FROM doc WHERE rel_path = ?1", [rel_path], |r| {
            r.get(0)
        })
        .optional()?;
    let Some(id) = existing else {
        return Ok(None);
    };
    conn.execute("DELETE FROM doc_fts WHERE doc_id = ?1", [id])?;
    conn.execute("DELETE FROM doc WHERE id = ?1", [id])?;
    Ok(Some(id))
}

/// One folder as `refresh_brain_kinds` reads it:
/// `(id, rel_path, name, previous brain_kind, anchor doc id, anchor title)`.
type FolderRow = (
    FolderId,
    String,
    String,
    String,
    Option<DocId>,
    Option<String>,
);

/// Recompute every folder's brain kind, title, and anchor. Cheap: one pass
/// over `folder` joined to its anchor candidates, no document bytes involved.
pub fn refresh_brain_kinds(conn: &Connection) -> Result<Vec<FolderId>, VaultError> {
    let mut stmt = conn.prepare(
        "SELECT f.id, f.rel_path, f.name, f.brain_kind,
                (SELECT d.id FROM doc d WHERE d.folder_id = f.id AND d.is_anchor = 1 LIMIT 1),
                (SELECT d.title FROM doc d WHERE d.folder_id = f.id AND d.is_anchor = 1 LIMIT 1)
         FROM folder f",
    )?;
    let rows: Vec<FolderRow> = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
            ))
        })?
        .collect::<Result<_, _>>()?;
    drop(stmt);

    let anchored: Vec<&str> = rows
        .iter()
        .filter(|r| r.4.is_some())
        .map(|r| r.1.as_str())
        .collect();

    let mut changed = Vec::new();
    for (id, rel_path, name, previous_kind, anchor_doc, anchor_title) in &rows {
        let kind = if anchor_doc.is_none() {
            "plain"
        } else if anchored.iter().any(|other| {
            !other.is_empty()
                && other.len() < rel_path.len()
                && rel_path.starts_with(&format!("{other}/"))
        }) {
            "sub_brain"
        } else {
            "brain"
        };
        let title = anchor_title
            .clone()
            .filter(|t| !t.is_empty())
            .unwrap_or_else(|| {
                if rel_path.is_empty() {
                    "Cortex".to_string()
                } else {
                    humanize_basename(name)
                }
            });
        conn.execute(
            "UPDATE folder SET brain_kind = ?2, anchor_doc = ?3, title = ?4 WHERE id = ?1",
            params![id, kind, anchor_doc, &title],
        )?;
        if kind != previous_kind {
            changed.push(*id);
        }
    }
    Ok(changed)
}
