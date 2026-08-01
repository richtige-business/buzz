//! Markdown → metadata. A line scanner, not a CommonMark parser: Obsidian
//! wikilinks and inline tags are not CommonMark, and line numbers come free.

use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

static WIKI_LINK: LazyLock<Regex> = LazyLock::new(|| {
    // [[target]] | [[target#anchor]] | [[target|alias]] | [[target#anchor|alias]]
    Regex::new(r"\[\[([^\]\|#]+)(?:#([^\]\|]+))?(?:\|([^\]]+))?\]\]")
        .expect("static wikilink pattern")
});

static INLINE_TAG: LazyLock<Regex> = LazyLock::new(|| {
    // A tag starts at a line start or after whitespace, so `url#frag` is not a tag.
    Regex::new(r"(?:^|\s)#([A-Za-z][\w/-]*)").expect("static tag pattern")
});

static CODE_SPAN: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"`[^`]*`").expect("static code span pattern"));

static ATX_HEADING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(#{1,6})\s+(.+?)\s*#*\s*$").expect("static heading pattern"));

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParsedHeading {
    pub level: u8,
    pub text: String,
    /// One-based line number in the source.
    pub line: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ParsedLink {
    pub target: String,
    pub anchor: Option<String>,
    pub alias: Option<String>,
    pub line: u32,
}

#[derive(Debug, Clone, Default)]
pub struct ParsedDoc {
    /// Frontmatter `title`, else the first H1. `None` means the caller falls
    /// back to `humanize_basename`.
    pub title: Option<String>,
    pub headings: Vec<ParsedHeading>,
    pub links: Vec<ParsedLink>,
    pub tags: Vec<String>,
    /// Source with frontmatter stripped — what goes into FTS.
    pub body: String,
    /// Set when the document indexed with a defect. Never fatal.
    pub error: Option<String>,
}

/// Split leading frontmatter from the body. Returns `(yaml, body, body_offset)`
/// where `body_offset` is the number of source lines consumed by frontmatter,
/// so heading and link line numbers stay source-accurate.
fn split_frontmatter(source: &str) -> (Option<&str>, &str, u32) {
    let rest = source.strip_prefix('\u{feff}').unwrap_or(source);
    let Some(after_open) = rest
        .strip_prefix("---\n")
        .or_else(|| rest.strip_prefix("---\r\n"))
    else {
        return (None, rest, 0);
    };
    let open_lines = 1;
    for (idx, _) in after_open.match_indices("\n---") {
        let tail = &after_open[idx + 4..];
        let closes = tail.is_empty() || tail.starts_with('\n') || tail.starts_with("\r\n");
        if !closes {
            continue;
        }
        let yaml = &after_open[..idx];
        let body = tail
            .strip_prefix("\r\n")
            .or_else(|| tail.strip_prefix('\n'))
            .unwrap_or(tail);
        let consumed = open_lines + yaml.lines().count() as u32 + 1;
        return (Some(yaml), body, consumed);
    }
    (None, rest, 0)
}

fn frontmatter_fields(yaml: &str) -> Result<(Option<String>, Vec<String>), String> {
    let value: serde_yaml::Value = serde_yaml::from_str(yaml).map_err(|e| e.to_string())?;
    let title = value
        .get("title")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let tags = match value.get("tags") {
        Some(serde_yaml::Value::Sequence(items)) => items
            .iter()
            .filter_map(|v| v.as_str())
            .map(|s| s.trim().trim_start_matches('#').to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        Some(serde_yaml::Value::String(one)) => one
            .split(',')
            .map(|s| s.trim().trim_start_matches('#').to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        _ => Vec::new(),
    };
    Ok((title, tags))
}

/// Parse one markdown document. Never fails — defects land in `error`.
pub fn parse_markdown(source: &str) -> ParsedDoc {
    let (yaml, body, offset) = split_frontmatter(source);
    let mut doc = ParsedDoc {
        body: body.to_string(),
        ..ParsedDoc::default()
    };

    if let Some(yaml) = yaml {
        match frontmatter_fields(yaml) {
            Ok((title, tags)) => {
                doc.title = title;
                doc.tags = tags;
            }
            Err(message) => doc.error = Some(format!("frontmatter: {message}")),
        }
    }

    let mut in_fence = false;
    for (index, raw_line) in body.lines().enumerate() {
        let line_no = offset + index as u32 + 1;
        let line = raw_line.trim_end_matches('\r');
        let fence = line.trim_start();
        if fence.starts_with("```") || fence.starts_with("~~~") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }

        if let Some(caps) = ATX_HEADING.captures(line) {
            let level = caps[1].len() as u8;
            let text = caps[2].trim().to_string();
            if doc.title.is_none() && level == 1 {
                doc.title = Some(text.clone());
            }
            doc.headings.push(ParsedHeading {
                level,
                text,
                line: line_no,
            });
            continue;
        }

        // Code spans hide wikilinks and tags; blank them before scanning.
        let scanned = CODE_SPAN.replace_all(line, " ");
        for caps in WIKI_LINK.captures_iter(&scanned) {
            doc.links.push(ParsedLink {
                target: caps[1].trim().to_string(),
                anchor: caps.get(2).map(|m| m.as_str().trim().to_string()),
                alias: caps.get(3).map(|m| m.as_str().trim().to_string()),
                line: line_no,
            });
        }
        for caps in INLINE_TAG.captures_iter(&scanned) {
            let tag = caps[1].to_string();
            if !doc.tags.contains(&tag) {
                doc.tags.push(tag);
            }
        }
    }

    doc.tags.dedup();
    doc
}

/// Turn a file or folder stem into a display title: `products-brain` → `Products`.
pub fn humanize_basename(stem: &str) -> String {
    let trimmed = stem.strip_suffix("-brain").unwrap_or(stem);
    let base = if trimmed.is_empty() { stem } else { trimmed };
    base.split(['-', '_'])
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}
