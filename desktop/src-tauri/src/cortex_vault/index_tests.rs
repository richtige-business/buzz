use rusqlite::Connection;
use tempfile::tempdir;

use super::index::*;
use super::schema::open_index;

fn open() -> (tempfile::TempDir, Connection) {
    let vault = tempdir().expect("tempdir");
    let (conn, _) = open_index(vault.path()).expect("open");
    (vault, conn)
}

fn put(conn: &Connection, rel_path: &str, source: &str) -> DocId {
    upsert_doc(
        conn,
        &DocInput {
            rel_path: rel_path.to_string(),
            mtime_ms: 1,
            size_bytes: source.len() as i64,
            source: source.to_string(),
        },
    )
    .expect("upsert")
}

#[test]
fn creates_the_folder_chain_once_and_reuses_it() {
    let (_v, conn) = open();
    let a = ensure_folder_chain(&conn, "brains/products-brain").expect("chain");
    let b = ensure_folder_chain(&conn, "brains/products-brain").expect("chain again");
    assert_eq!(a, b);

    let count: i64 = conn
        .query_row("SELECT count(*) FROM folder", [], |r| r.get(0))
        .expect("count");
    assert_eq!(count, 3, "root + brains + products-brain");
}

#[test]
fn a_document_title_prefers_frontmatter_then_h1_then_the_basename() {
    let (_v, conn) = open();
    put(
        &conn,
        "a.md",
        "---\ntitle: From Frontmatter\n---\n# Ignored\n",
    );
    put(&conn, "b.md", "# From Heading\n");
    put(&conn, "some-notes.md", "no heading here\n");

    let title = |rel: &str| -> String {
        conn.query_row("SELECT title FROM doc WHERE rel_path = ?1", [rel], |r| {
            r.get(0)
        })
        .expect("title")
    };
    assert_eq!(title("a.md"), "From Frontmatter");
    assert_eq!(title("b.md"), "From Heading");
    assert_eq!(title("some-notes.md"), "Some Notes");
}

#[test]
fn reindexing_one_document_replaces_only_its_own_rows() {
    let (_v, conn) = open();
    let keep = put(&conn, "keep.md", "# Keep\n[[Other]]\n#alpha\n");
    let target = put(&conn, "target.md", "# One\n[[Other]]\n#beta\n");

    put(&conn, "target.md", "# Two\n#gamma\n");

    let links_for = |id: DocId| -> i64 {
        conn.query_row("SELECT count(*) FROM link WHERE from_doc = ?1", [id], |r| {
            r.get(0)
        })
        .expect("links")
    };
    assert_eq!(links_for(target), 0, "old links are gone");
    assert_eq!(links_for(keep), 1, "the neighbour is untouched");

    let title: String = conn
        .query_row("SELECT title FROM doc WHERE id = ?1", [target], |r| {
            r.get(0)
        })
        .expect("title");
    assert_eq!(title, "Two");

    let tags: Vec<String> = conn
        .prepare("SELECT tag FROM tag WHERE doc_id = ?1")
        .expect("prepare")
        .query_map([target], |r| r.get(0))
        .expect("query")
        .collect::<Result<_, _>>()
        .expect("collect");
    assert_eq!(tags, vec!["gamma"]);
}

#[test]
fn reindexing_keeps_the_document_id_stable() {
    let (_v, conn) = open();
    let first = put(&conn, "a.md", "# One\n");
    let second = put(&conn, "a.md", "# Two\n");
    assert_eq!(first, second, "an open tab must survive a reindex");
}

#[test]
fn removing_a_document_clears_its_rows_and_reports_its_id() {
    let (_v, conn) = open();
    let id = put(&conn, "gone.md", "# Gone\n#tag\n[[X]]\n");
    let removed = remove_doc(&conn, "gone.md").expect("remove");
    assert_eq!(removed, Some(id));

    for table in ["tag", "link", "heading"] {
        let column = if table == "link" {
            "from_doc"
        } else {
            "doc_id"
        };
        let sql = format!("SELECT count(*) FROM {table} WHERE {column} = ?1");
        let count: i64 = conn
            .query_row(&sql, [id], |r| r.get(0))
            .expect("count rows");
        assert_eq!(count, 0, "{table} rows must cascade");
    }
    assert_eq!(remove_doc(&conn, "gone.md").expect("second remove"), None);
}

#[test]
fn derives_brain_and_sub_brain_from_all_three_anchor_forms() {
    let (_v, conn) = open();
    put(&conn, "brains/vision-brain/vision-brain.md", "# Vision\n");
    put(
        &conn,
        "brains/products-brain/products-brain.md",
        "# Products\n",
    );
    put(&conn, "brains/products-brain/cmndr/index.md", "# CMNDR\n");
    put(
        &conn,
        "brains/products-brain/agents/agents.md",
        "# Agents\n",
    );
    put(
        &conn,
        "brains/products-brain/loose/note.md",
        "# Loose Note\n",
    );
    refresh_brain_kinds(&conn).expect("refresh");

    let kind = |rel: &str| -> String {
        conn.query_row(
            "SELECT brain_kind FROM folder WHERE rel_path = ?1",
            [rel],
            |r| r.get(0),
        )
        .expect("kind")
    };
    assert_eq!(kind("brains/vision-brain"), "brain");
    assert_eq!(kind("brains/products-brain"), "brain");
    assert_eq!(kind("brains/products-brain/cmndr"), "sub_brain");
    assert_eq!(kind("brains/products-brain/agents"), "sub_brain");
    assert_eq!(kind("brains/products-brain/loose"), "plain");
    assert_eq!(
        kind("brains"),
        "plain",
        "a folder without an anchor is plain"
    );
}

#[test]
fn a_brain_folder_takes_its_title_from_the_anchor_document() {
    let (_v, conn) = open();
    put(
        &conn,
        "brains/vision-brain/vision-brain.md",
        "---\ntitle: The Long View\n---\n",
    );
    refresh_brain_kinds(&conn).expect("refresh");

    let title: String = conn
        .query_row(
            "SELECT title FROM folder WHERE rel_path = 'brains/vision-brain'",
            [],
            |r| r.get(0),
        )
        .expect("title");
    assert_eq!(title, "The Long View");

    let is_anchor: i64 = conn
        .query_row(
            "SELECT is_anchor FROM doc WHERE rel_path = 'brains/vision-brain/vision-brain.md'",
            [],
            |r| r.get(0),
        )
        .expect("anchor flag");
    assert_eq!(is_anchor, 1);
}

#[test]
fn a_malformed_document_indexes_with_an_error_and_does_not_abort() {
    let (_v, conn) = open();
    let id = put(&conn, "broken.md", "---\ntitle: [unclosed\n---\n# Broken\n");
    let error: Option<String> = conn
        .query_row("SELECT parse_error FROM doc WHERE id = ?1", [id], |r| {
            r.get(0)
        })
        .expect("row exists");
    assert!(error.is_some());
    let title: String = conn
        .query_row("SELECT title FROM doc WHERE id = ?1", [id], |r| r.get(0))
        .expect("title");
    assert_eq!(title, "Broken");
}
