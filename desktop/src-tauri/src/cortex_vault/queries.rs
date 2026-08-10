//! Reading out of the index, plus the link resolution that reading depends on.
//!
//! Split from `index.rs` deliberately: that module writes one document at a
//! time, this one answers the questions the UI asks. Everything here returns
//! titles, never paths — `doc_rel_path` is the single documented exception,
//! and exists only so the caller can read bytes off disk.

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

use super::index::{DocId, FolderId};
use super::parser::ParsedHeading;
use super::VaultError;

/// The folder a document sits in, as a rel_path prefix — used to prefer a
/// nearby link target over a distant one.
fn brain_prefix(rel_path: &str) -> String {
    match rel_path.rfind('/') {
        Some(at) => rel_path[..at].to_string(),
        None => String::new(),
    }
}

/// Point every link at a document where the target is unambiguous.
///
/// Preference order: a match inside the linking document's own subtree, then a
/// vault-wide unique match. Ambiguity and absence both leave NULL, which the
/// UI renders as dimmed, unclickable text rather than a broken link.
pub fn resolve_links(conn: &Connection) -> Result<(), VaultError> {
    let mut docs = conn.prepare("SELECT id, slug, rel_path FROM doc")?;
    let all: Vec<(DocId, String, String)> = docs
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    drop(docs);

    let mut links = conn.prepare("SELECT rowid, from_doc, target_raw FROM link")?;
    let pending: Vec<(i64, DocId, String)> = links
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    drop(links);

    let rel_of = |id: DocId| -> String {
        all.iter()
            .find(|d| d.0 == id)
            .map(|d| d.2.clone())
            .unwrap_or_default()
    };

    for (rowid, from_doc, target_raw) in pending {
        let wanted = target_raw
            .rsplit('/')
            .next()
            .unwrap_or(&target_raw)
            .trim()
            .trim_end_matches(".md")
            .to_lowercase();
        let candidates: Vec<&(DocId, String, String)> = all
            .iter()
            .filter(|d| d.1 == wanted && d.0 != from_doc)
            .collect();

        let resolved = match candidates.len() {
            0 => None,
            1 => Some(candidates[0].0),
            _ => {
                let prefix = brain_prefix(&rel_of(from_doc));
                let near: Vec<_> = candidates
                    .iter()
                    .filter(|d| !prefix.is_empty() && d.2.starts_with(&format!("{prefix}/")))
                    .collect();
                if near.len() == 1 {
                    Some(near[0].0)
                } else {
                    None
                }
            }
        };
        conn.execute(
            "UPDATE link SET to_doc = ?2 WHERE rowid = ?1",
            params![rowid, resolved],
        )?;
    }
    Ok(())
}

/// Resolve a single wikilink target for click-through, without touching the DB.
pub fn resolve_one_link(
    conn: &Connection,
    from_doc: DocId,
    target: &str,
) -> Result<Option<DocId>, VaultError> {
    let stored: Option<Option<DocId>> = conn
        .query_row(
            "SELECT to_doc FROM link WHERE from_doc = ?1 AND target_raw = ?2 LIMIT 1",
            params![from_doc, target],
            |r| r.get(0),
        )
        .optional()?;
    Ok(stored.flatten())
}

/// One row in the explorer tree.
#[derive(Debug, Clone, Serialize)]
pub struct TreeEntry {
    pub id: i64,
    /// "brain" | "sub_brain" | "folder" | "document"
    pub kind: String,
    pub title: String,
    /// Folders: number of visible children. Documents: 0.
    pub child_count: i64,
    pub has_error: bool,
}

/// One level of the tree. Folders sort before documents, each alphabetically
/// by title. The anchor document of a folder is never listed as its child.
pub fn tree_children(
    conn: &Connection,
    folder_id: Option<FolderId>,
) -> Result<Vec<TreeEntry>, VaultError> {
    let parent = match folder_id {
        Some(id) => id,
        None => conn
            .query_row("SELECT id FROM folder WHERE rel_path = ''", [], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or_else(|| VaultError::NotFound("vault root folder".into()))?,
    };

    let mut folders = conn.prepare(
        "SELECT f.id, f.brain_kind, f.title,
                (SELECT count(*) FROM doc d WHERE d.folder_id = f.id AND d.is_anchor = 0)
              + (SELECT count(*) FROM folder c WHERE c.parent_id = f.id)
         FROM folder f WHERE f.parent_id = ?1 ORDER BY f.title COLLATE NOCASE",
    )?;
    let mut out: Vec<TreeEntry> = folders
        .query_map([parent], |r| {
            let kind: String = r.get(1)?;
            Ok(TreeEntry {
                id: r.get(0)?,
                kind: if kind == "plain" {
                    "folder".to_string()
                } else {
                    kind
                },
                title: r.get(2)?,
                child_count: r.get(3)?,
                has_error: false,
            })
        })?
        .collect::<Result<_, _>>()?;
    drop(folders);

    let mut docs = conn.prepare(
        "SELECT id, title, parse_error FROM doc
         WHERE folder_id = ?1 AND is_anchor = 0 ORDER BY title COLLATE NOCASE",
    )?;
    let documents: Vec<TreeEntry> = docs
        .query_map([parent], |r| {
            Ok(TreeEntry {
                id: r.get(0)?,
                kind: "document".to_string(),
                title: r.get(1)?,
                child_count: 0,
                has_error: r.get::<_, Option<String>>(2)?.is_some(),
            })
        })?
        .collect::<Result<_, _>>()?;

    out.extend(documents);
    Ok(out)
}

/// Everything the document header and outline need. Titles only — never paths.
#[derive(Debug, Clone, Serialize)]
pub struct DocMeta {
    pub id: DocId,
    pub title: String,
    /// Ancestor folder titles from the vault root down, root itself excluded.
    pub breadcrumb: Vec<String>,
    pub headings: Vec<ParsedHeading>,
    pub tags: Vec<String>,
    pub parse_error: Option<String>,
}

pub fn doc_meta(conn: &Connection, doc_id: DocId) -> Result<DocMeta, VaultError> {
    let (title, folder_id, parse_error): (String, FolderId, Option<String>) = conn
        .query_row(
            "SELECT title, folder_id, parse_error FROM doc WHERE id = ?1",
            [doc_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| VaultError::NotFound(format!("document {doc_id}")))?;

    // Walk to the root collecting ancestors, then keep only the part of the
    // chain from the outermost brain downwards. Organisational folders above
    // the first brain (`brains/`, `notes/`) are scaffolding, not navigation —
    // the breadcrumb reads Brain > Sub-brain > Title, never a path.
    let mut chain: Vec<(String, String)> = Vec::new();
    let mut cursor = Some(folder_id);
    while let Some(id) = cursor {
        let row: Option<(String, String, String, Option<FolderId>)> = conn
            .query_row(
                "SELECT rel_path, title, brain_kind, parent_id FROM folder WHERE id = ?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;
        let Some((rel_path, folder_title, brain_kind, parent)) = row else {
            break;
        };
        if !rel_path.is_empty() {
            chain.push((folder_title, brain_kind));
        }
        cursor = parent;
    }
    chain.reverse();

    let first_brain = chain.iter().position(|(_, kind)| kind != "plain");
    let breadcrumb: Vec<String> = chain[first_brain.unwrap_or(0)..]
        .iter()
        .map(|(title, _)| title.clone())
        .collect();

    let mut heading_stmt =
        conn.prepare("SELECT level, text, line FROM heading WHERE doc_id = ?1 ORDER BY line")?;
    let headings: Vec<ParsedHeading> = heading_stmt
        .query_map([doc_id], |r| {
            Ok(ParsedHeading {
                level: r.get(0)?,
                text: r.get(1)?,
                line: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    drop(heading_stmt);

    let mut tag_stmt = conn.prepare("SELECT tag FROM tag WHERE doc_id = ?1 ORDER BY tag")?;
    let tags: Vec<String> = tag_stmt
        .query_map([doc_id], |r| r.get(0))?
        .collect::<Result<_, _>>()?;

    Ok(DocMeta {
        id: doc_id,
        title,
        breadcrumb,
        headings,
        tags,
        parse_error,
    })
}

/// The full ancestor `FolderId` chain of a document's own folder, outermost
/// first, ending with the document's immediate parent — every id on this
/// list is a real node in the sidebar tree, so the sidebar must expand all
/// of them to reveal the document.
///
/// Same cursor-loop shape as `doc_meta`'s breadcrumb walk, but deliberately
/// does NOT reuse its trimming: `doc_meta` keeps only the display-worthy
/// part of the chain (from the first brain down, as titles) because it
/// builds a breadcrumb. This returns every folder above that too, as ids —
/// the sidebar tree has a real row for each of them, id-addressed, so a
/// folder's display title drifting from its on-disk name can never break
/// this walk the way it could a title-matching one. The only folder
/// excluded is the vault root sentinel itself (`rel_path == ""`), which
/// has no row in the tree — `tree_children`'s root case reads it the same
/// way.
pub fn doc_ancestors(conn: &Connection, doc_id: DocId) -> Result<Vec<FolderId>, VaultError> {
    let folder_id: FolderId = conn
        .query_row("SELECT folder_id FROM doc WHERE id = ?1", [doc_id], |r| {
            r.get(0)
        })
        .optional()?
        .ok_or_else(|| VaultError::NotFound(format!("document {doc_id}")))?;

    let mut chain: Vec<FolderId> = Vec::new();
    let mut cursor = Some(folder_id);
    while let Some(id) = cursor {
        let row: Option<(String, Option<FolderId>)> = conn
            .query_row(
                "SELECT rel_path, parent_id FROM folder WHERE id = ?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((rel_path, parent)) = row else {
            break;
        };
        if !rel_path.is_empty() {
            chain.push(id);
        }
        cursor = parent;
    }
    chain.reverse();
    Ok(chain)
}

/// Incoming links. One indexed lookup — the frontend never scans for these.
#[derive(Debug, Clone, Serialize)]
pub struct Backlink {
    pub doc_id: DocId,
    pub title: String,
    pub line: i64,
    pub alias: Option<String>,
}

pub fn backlinks(conn: &Connection, doc_id: DocId) -> Result<Vec<Backlink>, VaultError> {
    let mut stmt = conn.prepare(
        "SELECT d.id, d.title, l.line, l.alias
         FROM link l JOIN doc d ON d.id = l.from_doc
         WHERE l.to_doc = ?1 ORDER BY d.title COLLATE NOCASE, l.line",
    )?;
    let rows: Vec<Backlink> = stmt
        .query_map([doc_id], |r| {
            Ok(Backlink {
                doc_id: r.get(0)?,
                title: r.get(1)?,
                line: r.get(2)?,
                alias: r.get(3)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// The one place a rel_path leaves the index — for reading bytes off disk.
pub fn doc_rel_path(conn: &Connection, doc_id: DocId) -> Result<String, VaultError> {
    conn.query_row("SELECT rel_path FROM doc WHERE id = ?1", [doc_id], |r| {
        r.get(0)
    })
    .optional()?
    .ok_or_else(|| VaultError::NotFound(format!("document {doc_id}")))
}

/// A resolved outbound wikilink — the target's identity, so the caller can
/// draw an edge without a second lookup.
#[derive(Debug, Clone, Serialize)]
pub struct GraphLink {
    pub to_doc: DocId,
    pub to_rel_path: String,
    pub to_title: String,
}

/// One document's identity, tags and resolved outbound links — the graph's
/// entire input. Never a body: the graph draws from what the index already
/// knows, not from re-reading the file.
#[derive(Debug, Clone, Serialize)]
pub struct GraphNode {
    pub id: DocId,
    pub rel_path: String,
    pub title: String,
    pub tags: Vec<String>,
    pub links: Vec<GraphLink>,
}

/// Every document in the vault, carrying its tags and its resolved outbound
/// links (`link.to_doc IS NOT NULL`). Unresolved links have no target node to
/// draw an edge to, so they are left out.
pub fn graph_nodes(conn: &Connection) -> Result<Vec<GraphNode>, VaultError> {
    let mut docs_stmt = conn.prepare("SELECT id, rel_path, title FROM doc ORDER BY id")?;
    let mut nodes: Vec<GraphNode> = docs_stmt
        .query_map([], |r| {
            Ok(GraphNode {
                id: r.get(0)?,
                rel_path: r.get(1)?,
                title: r.get(2)?,
                tags: Vec::new(),
                links: Vec::new(),
            })
        })?
        .collect::<Result<_, _>>()?;
    drop(docs_stmt);

    let mut tags_stmt = conn.prepare("SELECT doc_id, tag FROM tag ORDER BY doc_id, tag")?;
    let tag_rows: Vec<(DocId, String)> = tags_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    drop(tags_stmt);

    let mut links_stmt = conn.prepare(
        "SELECT l.from_doc, l.to_doc, d.rel_path, d.title
         FROM link l JOIN doc d ON d.id = l.to_doc
         WHERE l.to_doc IS NOT NULL
         ORDER BY l.from_doc, l.line",
    )?;
    let link_rows: Vec<(DocId, DocId, String, String)> = links_stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<Result<_, _>>()?;
    drop(links_stmt);

    for (doc_id, tag) in tag_rows {
        if let Some(node) = nodes.iter_mut().find(|n| n.id == doc_id) {
            node.tags.push(tag);
        }
    }
    for (from_doc, to_doc, to_rel_path, to_title) in link_rows {
        if let Some(node) = nodes.iter_mut().find(|n| n.id == from_doc) {
            node.links.push(GraphLink {
                to_doc,
                to_rel_path,
                to_title,
            });
        }
    }

    Ok(nodes)
}
