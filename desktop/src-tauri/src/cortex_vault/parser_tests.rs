// Tests for cortex_vault/parser.rs — pure, no filesystem.
use super::parser::*;

#[test]
fn takes_title_from_frontmatter_first() {
    let doc = parse_markdown("---\ntitle: Vision Brain\n---\n# Something Else\n");
    assert_eq!(doc.title.as_deref(), Some("Vision Brain"));
}

#[test]
fn falls_back_to_first_h1_then_stays_none() {
    let with_h1 = parse_markdown("intro\n# Real Title\n## Sub\n");
    assert_eq!(with_h1.title.as_deref(), Some("Real Title"));

    let without = parse_markdown("just prose, no heading\n");
    assert_eq!(without.title, None);
}

#[test]
fn malformed_frontmatter_records_error_without_losing_body() {
    let doc = parse_markdown("---\ntitle: [unclosed\n---\n# Title\nbody\n");
    assert!(doc.error.is_some(), "expected a parse error");
    assert_eq!(doc.title.as_deref(), Some("Title"), "falls back to the H1");
    assert!(doc.body.contains("body"));
}

#[test]
fn collects_headings_with_one_based_line_numbers() {
    let doc = parse_markdown("# One\ntext\n### Three\n");
    let lines: Vec<_> = doc
        .headings
        .iter()
        .map(|h| (h.level, h.text.as_str(), h.line))
        .collect();
    assert_eq!(lines, vec![(1, "One", 1), (3, "Three", 3)]);
}

#[test]
fn headings_inside_fenced_code_are_not_headings() {
    let doc = parse_markdown("# Real\n```\n# Not A Heading\n```\n# Also Real\n");
    let texts: Vec<_> = doc.headings.iter().map(|h| h.text.as_str()).collect();
    assert_eq!(texts, vec!["Real", "Also Real"]);
}

#[test]
fn parses_wikilinks_with_alias_and_anchor() {
    let doc = parse_markdown("see [[Vision Brain|the vision]] and [[Sales#Q3]] and [[Plain]]\n");
    let got: Vec<_> = doc
        .links
        .iter()
        .map(|l| (l.target.as_str(), l.anchor.as_deref(), l.alias.as_deref()))
        .collect();
    assert_eq!(
        got,
        vec![
            ("Vision Brain", None, Some("the vision")),
            ("Sales", Some("Q3"), None),
            ("Plain", None, None),
        ]
    );
}

#[test]
fn wikilinks_inside_code_spans_and_fences_are_ignored() {
    let doc = parse_markdown("`[[NotALink]]`\n```\n[[AlsoNot]]\n```\n[[Yes]]\n");
    let targets: Vec<_> = doc.links.iter().map(|l| l.target.as_str()).collect();
    assert_eq!(targets, vec!["Yes"]);
}

#[test]
fn collects_frontmatter_and_inline_tags_deduplicated() {
    let doc = parse_markdown("---\ntags: [alpha, beta]\n---\nprose #beta #gamma/nested\n");
    let mut tags = doc.tags.clone();
    tags.sort();
    assert_eq!(tags, vec!["alpha", "beta", "gamma/nested"]);
}

#[test]
fn hash_in_url_or_code_is_not_a_tag() {
    let doc = parse_markdown("see https://x.dev/a#frag and `#nope`\n");
    assert!(doc.tags.is_empty(), "got {:?}", doc.tags);
}

#[test]
fn handles_crlf_and_bom() {
    let doc = parse_markdown("\u{feff}---\r\ntitle: CRLF\r\n---\r\n# H\r\n[[Link]]\r\n");
    assert_eq!(doc.title.as_deref(), Some("CRLF"));
    assert_eq!(doc.links.len(), 1);
}

#[test]
fn humanizes_basenames_for_title_fallback() {
    assert_eq!(humanize_basename("products-brain"), "Products");
    assert_eq!(humanize_basename("la_chaine_notes"), "La Chaine Notes");
    assert_eq!(humanize_basename("index"), "Index");
}
