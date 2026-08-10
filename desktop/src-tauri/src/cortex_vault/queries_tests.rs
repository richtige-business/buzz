use rusqlite::Connection;
use tempfile::tempdir;

use super::index::{refresh_brain_kinds, remove_doc, upsert_doc, DocId, DocInput};
use super::queries::*;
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
fn resolves_links_by_slug_case_insensitively() {
    let (_v, conn) = open();
    let target = put(&conn, "brains/vision-brain/roadmap.md", "# Roadmap\n");
    let from = put(&conn, "notes/a.md", "see [[RoadMap]]\n");
    resolve_links(&conn).expect("resolve");

    let to: Option<DocId> = conn
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| {
            r.get(0)
        })
        .expect("link row");
    assert_eq!(to, Some(target));
}

#[test]
fn a_same_folder_target_wins_over_a_distant_one() {
    let (_v, conn) = open();
    put(&conn, "brains/a-brain/a-brain.md", "# A\n");
    put(&conn, "brains/b-brain/b-brain.md", "# B\n");
    let near = put(&conn, "brains/a-brain/notes.md", "# Notes\n");
    let _far = put(&conn, "brains/b-brain/notes.md", "# Notes\n");
    let from = put(&conn, "brains/a-brain/index-note.md", "[[notes]]\n");
    refresh_brain_kinds(&conn).expect("refresh");
    resolve_links(&conn).expect("resolve");

    let to: Option<DocId> = conn
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| {
            r.get(0)
        })
        .expect("link row");
    assert_eq!(to, Some(near));
}

#[test]
fn ambiguous_and_missing_targets_stay_unresolved() {
    let (_v, conn) = open();
    put(&conn, "x/notes.md", "# Notes\n");
    put(&conn, "y/notes.md", "# Notes\n");
    let from = put(&conn, "root.md", "[[notes]] and [[nowhere]]\n");
    resolve_links(&conn).expect("resolve");

    let unresolved: i64 = conn
        .query_row(
            "SELECT count(*) FROM link WHERE from_doc = ?1 AND to_doc IS NULL",
            [from],
            |r| r.get(0),
        )
        .expect("count");
    assert_eq!(unresolved, 2);
}

#[test]
fn deleting_a_target_unresolves_the_links_pointing_at_it() {
    let (_v, conn) = open();
    put(&conn, "target.md", "# Target\n");
    let from = put(&conn, "source.md", "[[target]]\n");
    resolve_links(&conn).expect("resolve");
    remove_doc(&conn, "target.md").expect("remove");

    let to: Option<DocId> = conn
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| {
            r.get(0)
        })
        .expect("link row");
    assert_eq!(to, None, "ON DELETE SET NULL must hold");
}

#[test]
fn tree_children_hide_the_anchor_document_and_count_children() {
    let (_v, conn) = open();
    put(&conn, "brains/vision-brain/vision-brain.md", "# Vision\n");
    put(&conn, "brains/vision-brain/one.md", "# One\n");
    put(&conn, "brains/vision-brain/two.md", "# Two\n");
    refresh_brain_kinds(&conn).expect("refresh");

    let brain_id: i64 = conn
        .query_row(
            "SELECT id FROM folder WHERE rel_path = 'brains/vision-brain'",
            [],
            |r| r.get(0),
        )
        .expect("brain id");
    let children = tree_children(&conn, Some(brain_id)).expect("children");
    let titles: Vec<_> = children.iter().map(|c| c.title.as_str()).collect();
    assert_eq!(
        titles,
        vec!["One", "Two"],
        "the anchor is not listed as a child"
    );

    let brains_id: i64 = conn
        .query_row("SELECT id FROM folder WHERE rel_path = 'brains'", [], |r| {
            r.get(0)
        })
        .expect("brains id");
    let top = tree_children(&conn, Some(brains_id)).expect("top");
    assert_eq!(top.len(), 1);
    assert_eq!(top[0].kind, "brain");
    assert_eq!(top[0].title, "Vision");
    assert_eq!(top[0].child_count, 2);
}

#[test]
fn doc_meta_carries_a_title_breadcrumb_never_a_path() {
    let (_v, conn) = open();
    put(
        &conn,
        "brains/products-brain/products-brain.md",
        "---\ntitle: Products\n---\n",
    );
    put(
        &conn,
        "brains/products-brain/cmndr/index.md",
        "---\ntitle: CMNDR\n---\n",
    );
    let leaf = put(
        &conn,
        "brains/products-brain/cmndr/spec.md",
        "# Spec\n## Details\n#alpha\n",
    );
    refresh_brain_kinds(&conn).expect("refresh");

    let meta = doc_meta(&conn, leaf).expect("meta");
    assert_eq!(meta.title, "Spec");
    assert_eq!(meta.breadcrumb, vec!["Products", "CMNDR"]);
    assert_eq!(meta.headings.len(), 2);
    assert_eq!(meta.tags, vec!["alpha"]);
    assert!(
        !meta
            .breadcrumb
            .iter()
            .any(|part| part.contains('/') || part.ends_with(".md")),
        "no raw path fragments may reach the UI"
    );
}

#[test]
fn the_breadcrumb_keeps_plain_folders_inside_a_brain() {
    let (_v, conn) = open();
    put(
        &conn,
        "brains/products-brain/products-brain.md",
        "---\ntitle: Products\n---\n",
    );
    let leaf = put(&conn, "brains/products-brain/loose/note.md", "# Note\n");
    refresh_brain_kinds(&conn).expect("refresh");

    let meta = doc_meta(&conn, leaf).expect("meta");
    assert_eq!(
        meta.breadcrumb,
        vec!["Products", "Loose"],
        "scaffolding above the brain is dropped, structure inside it is kept"
    );
}

#[test]
fn a_document_outside_any_brain_keeps_its_folder_titles() {
    let (_v, conn) = open();
    let leaf = put(&conn, "scratch/ideas/one.md", "# One\n");
    refresh_brain_kinds(&conn).expect("refresh");

    let meta = doc_meta(&conn, leaf).expect("meta");
    assert_eq!(meta.breadcrumb, vec!["Scratch", "Ideas"]);
}

#[test]
fn doc_ancestors_returns_the_full_untrimmed_chain_including_the_immediate_parent() {
    let (_v, conn) = open();
    put(
        &conn,
        "brains/products-brain/products-brain.md",
        "---\ntitle: Products\n---\n",
    );
    put(
        &conn,
        "brains/products-brain/cmndr/index.md",
        "---\ntitle: CMNDR\n---\n",
    );
    let leaf = put(
        &conn,
        "brains/products-brain/cmndr/spec.md",
        "# Spec\n## Details\n#alpha\n",
    );
    refresh_brain_kinds(&conn).expect("refresh");

    let brains_id: i64 = conn
        .query_row("SELECT id FROM folder WHERE rel_path = 'brains'", [], |r| {
            r.get(0)
        })
        .expect("brains id");
    let products_brain_id: i64 = conn
        .query_row(
            "SELECT id FROM folder WHERE rel_path = 'brains/products-brain'",
            [],
            |r| r.get(0),
        )
        .expect("products-brain id");
    let cmndr_id: i64 = conn
        .query_row(
            "SELECT id FROM folder WHERE rel_path = 'brains/products-brain/cmndr'",
            [],
            |r| r.get(0),
        )
        .expect("cmndr id");

    let ancestors = doc_ancestors(&conn, leaf).expect("ancestors");
    assert_eq!(
        ancestors,
        vec![brains_id, products_brain_id, cmndr_id],
        "the full untrimmed chain, outermost first, including the doc's own \
         immediate parent — unlike doc_meta's breadcrumb, this must not be \
         trimmed to start at the first brain"
    );
}

#[test]
fn doc_ancestors_is_empty_for_a_document_directly_at_the_vault_root() {
    let (_v, conn) = open();
    let leaf = put(&conn, "note.md", "# Note\n");
    let ancestors = doc_ancestors(&conn, leaf).expect("ancestors");
    assert_eq!(ancestors, Vec::<i64>::new());
}

#[test]
fn doc_ancestors_errors_for_an_unknown_doc() {
    let (_v, conn) = open();
    assert!(doc_ancestors(&conn, 9999).is_err());
}

#[test]
fn backlinks_come_back_with_the_source_title_and_line() {
    let (_v, conn) = open();
    let target = put(&conn, "target.md", "# Target\n");
    put(&conn, "source.md", "intro\n[[target|see this]]\n");
    resolve_links(&conn).expect("resolve");

    let links = backlinks(&conn, target).expect("backlinks");
    assert_eq!(links.len(), 1);
    assert_eq!(links[0].title, "Source");
    assert_eq!(links[0].line, 2);
    assert_eq!(links[0].alias.as_deref(), Some("see this"));
}

#[test]
fn resolve_one_link_answers_from_the_stored_resolution() {
    let (_v, conn) = open();
    let target = put(&conn, "target.md", "# Target\n");
    let from = put(&conn, "source.md", "[[target]] and [[ghost]]\n");
    resolve_links(&conn).expect("resolve");

    assert_eq!(
        resolve_one_link(&conn, from, "target").expect("resolve one"),
        Some(target)
    );
    assert_eq!(
        resolve_one_link(&conn, from, "ghost").expect("resolve one"),
        None
    );
}

#[test]
fn graph_nodes_carries_tags_and_resolved_links() {
    let (_v, conn) = open();
    let target = put(&conn, "brains/a/target.md", "# Target\n#alpha\n");
    let from = put(
        &conn,
        "brains/a/source.md",
        "#beta\n[[target]] and [[ghost]]\n",
    );
    resolve_links(&conn).expect("resolve");

    let nodes = graph_nodes(&conn).expect("graph nodes");
    assert_eq!(nodes.len(), 2);

    let target_node = nodes.iter().find(|n| n.id == target).expect("target node");
    assert_eq!(target_node.rel_path, "brains/a/target.md");
    assert_eq!(target_node.title, "Target");
    assert_eq!(target_node.tags, vec!["alpha"]);
    assert!(
        target_node.links.is_empty(),
        "target has no outbound links"
    );

    let source_node = nodes.iter().find(|n| n.id == from).expect("source node");
    assert_eq!(source_node.tags, vec!["beta"]);
    assert_eq!(
        source_node.links.len(),
        1,
        "the unresolved [[ghost]] link must not appear"
    );
    assert_eq!(source_node.links[0].to_doc, target);
    assert_eq!(source_node.links[0].to_rel_path, "brains/a/target.md");
    assert_eq!(source_node.links[0].to_title, "Target");
}

#[test]
fn doc_rel_path_is_the_only_way_a_path_leaves_the_index() {
    let (_v, conn) = open();
    let id = put(&conn, "brains/a/note.md", "# Note\n");
    assert_eq!(
        doc_rel_path(&conn, id).expect("rel path"),
        "brains/a/note.md"
    );
    assert!(doc_rel_path(&conn, 9999).is_err(), "unknown id must error");
}
