# Cortex Vault + Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Brain screen's full-vault-reload data layer and DOM-heavy UI with a Rust/SQLite incremental index and a virtualized, Cortex-native workspace shell.

**Architecture:** A Rust module (`src-tauri/src/cortex_vault/`) owns the truth: it walks the vault, parses only files whose mtime/size changed, keeps a SQLite index beside the vault, and emits small deltas carrying document identities. A thin React layer (`desktop/src/features/cortex/`) queries that index for exactly what is on screen — one level of tree, one document, one backlink list — and merges deltas into three small stores. The old `features/brain/` stays untouched behind a setting.

**Tech Stack:** Rust + rusqlite (bundled SQLite, FTS5), notify-debouncer-full, serde_yaml, regex. React 19, TanStack Router, `@tanstack/react-virtual` via `shared/ui/VirtualizedList`, Tailwind with Buzz tokens.

**Spec:** `docs/superpowers/specs/2026-08-01-cortex-vault-workspace-design.md`

## Global Constraints

- **No new dependencies.** Everything needed is already in `desktop/src-tauri/Cargo.toml` (`rusqlite` 0.37 bundled, `notify-debouncer-full` 0.7, `serde_yaml` 0.9, `regex` 1, `tempfile` 3) and `desktop/package.json` (`@tanstack/react-virtual`, `@tanstack/react-router`).
- **The Cortex folder is read-only in this phase.** No writes, no renames, no moves. The index lives at `<vault>/.buzz/cortex-index.db`.
- **No raw filesystem paths in the UI** — not in rows, not in tooltips, not in the breadcrumb. Labels are always resolved titles.
- **No `unsafe`.** No new `unwrap()` or `expect()` in production paths — use `?` and proper error types. Test code may use `expect()`.
- **Rem-based text only** in React — stock Tailwind tokens or `text-2xs`/`text-3xs`. Never `text-[13px]` or arbitrary rem literals. CI guard: `pnpm check:px-text`.
- **Commit with `git commit -s`** — the DCO check fails any commit without a `Signed-off-by` trailer.
- **Activate hermit before any git/cargo/pnpm command:** `. ./bin/activate-hermit` from the repo root.
- Frontend tests are `*.test.mjs` next to the source, run with `pnpm test`. Rust tests live in a sibling `*_tests.rs` included via `#[cfg(test)] mod`, run with `cargo test --manifest-path desktop/src-tauri/Cargo.toml`.
- Rust module path: `desktop/src-tauri/src/cortex_vault/`. Frontend path: `desktop/src/features/cortex/`.

## File Structure

**Rust — `desktop/src-tauri/src/cortex_vault/`**

| File | Responsibility |
|---|---|
| `mod.rs` | module wiring, re-exports, shared `VaultError` |
| `parser.rs` | markdown bytes → `ParsedDoc`. Pure, no IO. |
| `parser_tests.rs` | parser fixtures |
| `schema.rs` | DDL, `SCHEMA_VERSION`, open-or-rebuild |
| `schema_tests.rs` | schema version + rebuild behaviour |
| `index.rs` | apply `ParsedDoc` batches, derive brain kinds, resolve links, run queries |
| `index_tests.rs` | incrementality, brain derivation, link resolution |
| `scanner.rs` | recursive walk, mtime/size diff, removal sweep |
| `scanner_tests.rs` | scan over a temp vault |
| `watcher.rs` | debounced FS events → changed/removed path sets |
| `api.rs` | Tauri commands + `cortex://delta` emission + `VaultHandle` state |

**Frontend — `desktop/src/features/cortex/`**

| File | Responsibility |
|---|---|
| `ipc/vaultClient.ts` | typed `invoke` wrappers, one function per command |
| `ipc/types.ts` | shared types mirroring the Rust serde structs |
| `store/treeStore.ts` | expanded folders, loaded child slices |
| `store/workspaceStore.ts` | panes, tabs, focus, panel collapse (persisted) |
| `store/docStore.ts` | LRU cache of open document content |
| `store/applyDelta.ts` | one delta → targeted invalidations |
| `ui/CortexScreen.tsx` | screen root: vault lifecycle, layout frame |
| `ui/Explorer.tsx` | virtualized Cortex tree |
| `ui/ExplorerRow.tsx` | one row: brain / sub-brain / document |
| `ui/PaneArea.tsx` | tabs + splits, renders only the active pane |
| `ui/DocumentPane.tsx` | one document, read-only render + breadcrumb |
| `ui/ContextPanel.tsx` | backlinks + outline |
| `ui/QuickSwitcher.tsx` | `Cmd+O` title search |
| `lib/wikilink.ts` | wikilink click resolution against the index |

## Task Sequence

Tasks 1–7 are Rust and land in order. Tasks 8–14 are frontend and depend on 7.

---

### Task 1: Baseline measurement

**Files:**
- Create: `desktop/scripts/cortex-baseline.mjs`
- Create: `docs/superpowers/plans/2026-08-01-cortex-baseline.md`

**Interfaces:**
- Produces: a committed baseline document with five numbers, referenced by Task 14's performance gate.

The spec's budgets are only meaningful against measured numbers. Measure the current implementation first so the improvement is documented rather than asserted.

- [ ] **Step 1: Write the measurement script**

Create `desktop/scripts/cortex-baseline.mjs`:

```js
#!/usr/bin/env node
// Measures the CURRENT brain implementation against the five spec budgets.
// Run against the real Cortex vault, not a fixture.
import { performance } from "node:perf_hooks";
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

const VAULT = process.argv[2];
if (!VAULT) {
  console.error("usage: node cortex-baseline.mjs <vault-path>");
  process.exit(1);
}

async function walk(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

// Mirrors what importPersonalCortex does today: read every file, every time.
const t0 = performance.now();
const files = await walk(VAULT);
const contents = await Promise.all(files.map((f) => readFile(f, "utf8")));
const t1 = performance.now();

const bytes = contents.reduce((n, c) => n + Buffer.byteLength(c), 0);
console.log(JSON.stringify({
  documents: files.length,
  bytes,
  fullVaultReadMs: Math.round(t1 - t0),
}, null, 2));
```

- [ ] **Step 2: Run it against the real vault**

```bash
node desktop/scripts/cortex-baseline.mjs ~/Desktop/Deins/cortex
```

Expected: JSON with roughly `documents: 622`. Note `fullVaultReadMs` — this is the floor of what happens on *every* keystroke today, before parsing, projection, layout, and React rendering.

- [ ] **Step 3: Measure the app-level numbers by hand**

Start the app (`just desktop-dev`), open the Brain screen with a DevTools performance recording, and record five numbers into `docs/superpowers/plans/2026-08-01-cortex-baseline.md`:

| Metric | How to measure | Budget (spec) |
|---|---|---|
| Cold start to interactive tree | Performance recording from route entry to first painted tree | < 300 ms warm / < 2 s cold |
| Delta after single-file change | `touch` one file in the vault, measure to repaint | < 100 ms |
| Explorer scroll frame time | Performance recording while scrolling the tree | < 16 ms |
| Open a document | Click a document, measure to painted content | < 120 ms |
| Peak JS heap on the Brain screen | DevTools Memory snapshot | record only, no budget |

Write the actual observed numbers. Do not estimate — if a measurement cannot be taken, write why.

- [ ] **Step 4: Commit**

```bash
git add desktop/scripts/cortex-baseline.mjs docs/superpowers/plans/2026-08-01-cortex-baseline.md
git commit -s -m "perf: measure the current Brain screen against the Cortex vault"
```

---

### Task 2: Markdown parser

**Files:**
- Create: `desktop/src-tauri/src/cortex_vault/mod.rs`
- Create: `desktop/src-tauri/src/cortex_vault/parser.rs`
- Create: `desktop/src-tauri/src/cortex_vault/parser_tests.rs`
- Modify: `desktop/src-tauri/src/lib.rs` (add `mod cortex_vault;`)

**Interfaces:**
- Produces:
  - `pub struct ParsedDoc { pub title: Option<String>, pub headings: Vec<ParsedHeading>, pub links: Vec<ParsedLink>, pub tags: Vec<String>, pub body: String, pub error: Option<String> }`
  - `pub struct ParsedHeading { pub level: u8, pub text: String, pub line: u32 }`
  - `pub struct ParsedLink { pub target: String, pub anchor: Option<String>, pub alias: Option<String>, pub line: u32 }`
  - `pub fn parse_markdown(source: &str) -> ParsedDoc`
  - `pub fn humanize_basename(stem: &str) -> String`

- [ ] **Step 1: Write the failing tests**

Create `desktop/src-tauri/src/cortex_vault/parser_tests.rs`:

```rust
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
    let lines: Vec<_> = doc.headings.iter().map(|h| (h.level, h.text.as_str(), h.line)).collect();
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
```

- [ ] **Step 2: Run to verify it fails**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault
```

Expected: FAIL — `cortex_vault` module does not exist.

- [ ] **Step 3: Create the module root**

Create `desktop/src-tauri/src/cortex_vault/mod.rs`:

```rust
//! Incremental Cortex vault index: parse, index, watch, serve.
//!
//! The vault on disk is the truth; this module keeps a disposable SQLite
//! mirror of its metadata beside it so the UI can ask small questions
//! instead of reloading the corpus.

pub mod parser;

#[cfg(test)]
mod parser_tests;

/// Every failure that can leave this module.
#[derive(Debug)]
pub enum VaultError {
    Io(std::io::Error),
    Db(rusqlite::Error),
    NotFound(String),
}

impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            VaultError::Io(e) => write!(f, "vault io: {e}"),
            VaultError::Db(e) => write!(f, "vault index: {e}"),
            VaultError::NotFound(what) => write!(f, "not found: {what}"),
        }
    }
}

impl std::error::Error for VaultError {}

impl From<std::io::Error> for VaultError {
    fn from(e: std::io::Error) -> Self {
        VaultError::Io(e)
    }
}

impl From<rusqlite::Error> for VaultError {
    fn from(e: rusqlite::Error) -> Self {
        VaultError::Db(e)
    }
}

/// Tauri commands return strings; this is the single conversion point.
impl From<VaultError> for String {
    fn from(e: VaultError) -> Self {
        e.to_string()
    }
}
```

Add to `desktop/src-tauri/src/lib.rs`, next to the other top-level `mod` declarations:

```rust
mod cortex_vault;
```

- [ ] **Step 4: Implement the parser**

Create `desktop/src-tauri/src/cortex_vault/parser.rs`:

```rust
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
    let Some(after_open) = rest.strip_prefix("---\n").or_else(|| rest.strip_prefix("---\r\n"))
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
        let body = tail.strip_prefix("\r\n").or_else(|| tail.strip_prefix('\n')).unwrap_or(tail);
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
    let mut doc = ParsedDoc { body: body.to_string(), ..ParsedDoc::default() };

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
            doc.headings.push(ParsedHeading { level, text, line: line_no });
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
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::parser
```

Expected: PASS, 11 tests.

If `LazyLock` is unavailable, the toolchain is below Rust 1.80 — check `rust-toolchain.toml` and use `std::sync::OnceLock` with an accessor function instead. Do not add `once_cell`.

- [ ] **Step 6: Format, lint, commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
git add desktop/src-tauri/src/cortex_vault desktop/src-tauri/src/lib.rs
git commit -s -m "feat(cortex): parse markdown metadata without a CommonMark dependency"
```

---

### Task 3: SQLite schema

**Files:**
- Create: `desktop/src-tauri/src/cortex_vault/schema.rs`
- Create: `desktop/src-tauri/src/cortex_vault/schema_tests.rs`
- Modify: `desktop/src-tauri/src/cortex_vault/mod.rs`

**Interfaces:**
- Consumes: `VaultError` from Task 2.
- Produces:
  - `pub const SCHEMA_VERSION: i64`
  - `pub fn open_index(vault_root: &Path) -> Result<(Connection, bool), VaultError>` — the `bool` is `rebuilt`
  - `pub fn index_path(vault_root: &Path) -> PathBuf`

- [ ] **Step 1: Write the failing tests**

Create `desktop/src-tauri/src/cortex_vault/schema_tests.rs`:

```rust
use super::schema::*;
use tempfile::tempdir;

#[test]
fn creates_the_index_beside_the_vault_and_reports_a_rebuild() {
    let vault = tempdir().expect("tempdir");
    let (conn, rebuilt) = open_index(vault.path()).expect("open");
    assert!(rebuilt, "a fresh index counts as a rebuild");
    assert!(index_path(vault.path()).exists());

    let version: i64 = conn
        .query_row("SELECT value FROM meta WHERE key = 'schema_version'", [], |r| {
            r.get::<_, String>(0)
        })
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
        conn.execute("UPDATE meta SET value = '0' WHERE key = 'schema_version'", [])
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
        .query_row("SELECT count(*) FROM doc_fts WHERE doc_fts MATCH 'long'", [], |r| r.get(0))
        .expect("fts query");
    assert_eq!(hits, 1);
}
```

- [ ] **Step 2: Run to verify it fails**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::schema
```

Expected: FAIL — `schema` module does not exist.

- [ ] **Step 3: Implement the schema**

Create `desktop/src-tauri/src/cortex_vault/schema.rs`:

```rust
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
    conn.query_row("SELECT value FROM meta WHERE key = 'schema_version'", [], |row| {
        row.get::<_, String>(0)
    })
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
```

Register both modules in `mod.rs`:

```rust
pub mod parser;
pub mod schema;

#[cfg(test)]
mod parser_tests;
#[cfg(test)]
mod schema_tests;
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::schema
```

Expected: PASS, 5 tests. If `fts5_is_available_in_the_bundled_sqlite` fails, add `"bundled-full"` to the rusqlite features in `desktop/src-tauri/Cargo.toml` — that is the one permitted dependency change, and record it in the commit message.

- [ ] **Step 5: Add .buzz to gitignore**

The index sits inside the Cortex vault, which is a git repo. In `/Users/lucrobuste/Desktop/Deins/.gitignore` add:

```gitignore
# Cortex vault index — disposable, rebuilt on demand
.buzz/
```

- [ ] **Step 6: Format, lint, commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
git add desktop/src-tauri/src/cortex_vault
git commit -s -m "feat(cortex): add the disposable SQLite index schema"
```

---

### Task 4: Index writes — folders, documents, brain kinds

**Files:**
- Create: `desktop/src-tauri/src/cortex_vault/index.rs`
- Create: `desktop/src-tauri/src/cortex_vault/index_tests.rs`
- Modify: `desktop/src-tauri/src/cortex_vault/mod.rs`

**Interfaces:**
- Consumes: `parse_markdown`, `humanize_basename` (Task 2); `open_index` (Task 3).
- Produces:
  - `pub type DocId = i64; pub type FolderId = i64;`
  - `pub struct DocInput { pub rel_path: String, pub mtime_ms: i64, pub size_bytes: i64, pub source: String }`
  - `pub fn ensure_folder_chain(conn: &Connection, rel_dir: &str) -> Result<FolderId, VaultError>`
  - `pub fn upsert_doc(conn: &Connection, input: &DocInput) -> Result<DocId, VaultError>`
  - `pub fn remove_doc(conn: &Connection, rel_path: &str) -> Result<Option<DocId>, VaultError>`
  - `pub fn refresh_brain_kinds(conn: &Connection) -> Result<Vec<FolderId>, VaultError>`

- [ ] **Step 1: Write the failing tests**

Create `desktop/src-tauri/src/cortex_vault/index_tests.rs`:

```rust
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
    put(&conn, "a.md", "---\ntitle: From Frontmatter\n---\n# Ignored\n");
    put(&conn, "b.md", "# From Heading\n");
    put(&conn, "some-notes.md", "no heading here\n");

    let title = |rel: &str| -> String {
        conn.query_row("SELECT title FROM doc WHERE rel_path = ?1", [rel], |r| r.get(0))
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
        conn.query_row("SELECT count(*) FROM link WHERE from_doc = ?1", [id], |r| r.get(0))
            .expect("links")
    };
    assert_eq!(links_for(target), 0, "old links are gone");
    assert_eq!(links_for(keep), 1, "the neighbour is untouched");

    let title: String = conn
        .query_row("SELECT title FROM doc WHERE id = ?1", [target], |r| r.get(0))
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
        let count: i64 = conn
            .query_row(&format!("SELECT count(*) FROM {table} WHERE doc_id = ?1 OR ?1 = -1"), [id], |r| r.get(0))
            .unwrap_or(0);
        assert_eq!(count, 0, "{table} rows must cascade");
    }
    assert_eq!(remove_doc(&conn, "gone.md").expect("second remove"), None);
}

#[test]
fn derives_brain_and_sub_brain_from_all_three_anchor_forms() {
    let (_v, conn) = open();
    put(&conn, "brains/vision-brain/vision-brain.md", "# Vision\n");
    put(&conn, "brains/products-brain/products-brain.md", "# Products\n");
    put(&conn, "brains/products-brain/cmndr/index.md", "# CMNDR\n");
    put(&conn, "brains/products-brain/agents/agents.md", "# Agents\n");
    put(&conn, "brains/products-brain/loose/note.md", "# Loose Note\n");
    refresh_brain_kinds(&conn).expect("refresh");

    let kind = |rel: &str| -> String {
        conn.query_row("SELECT brain_kind FROM folder WHERE rel_path = ?1", [rel], |r| r.get(0))
            .expect("kind")
    };
    assert_eq!(kind("brains/vision-brain"), "brain");
    assert_eq!(kind("brains/products-brain"), "brain");
    assert_eq!(kind("brains/products-brain/cmndr"), "sub_brain");
    assert_eq!(kind("brains/products-brain/agents"), "sub_brain");
    assert_eq!(kind("brains/products-brain/loose"), "plain");
    assert_eq!(kind("brains"), "plain", "a folder without an anchor is plain");
}

#[test]
fn a_brain_folder_takes_its_title_from_the_anchor_document() {
    let (_v, conn) = open();
    put(&conn, "brains/vision-brain/vision-brain.md", "---\ntitle: The Long View\n---\n");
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
        .query_row("SELECT parse_error FROM doc WHERE id = ?1", [id], |r| r.get(0))
        .expect("row exists");
    assert!(error.is_some());
    let title: String = conn
        .query_row("SELECT title FROM doc WHERE id = ?1", [id], |r| r.get(0))
        .expect("title");
    assert_eq!(title, "Broken");
}
```

- [ ] **Step 2: Run to verify it fails**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::index
```

Expected: FAIL — `index` module does not exist.

- [ ] **Step 3: Implement index writes**

Create `desktop/src-tauri/src/cortex_vault/index.rs`:

```rust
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

/// The three filenames that make a folder a brain.
fn is_anchor_name(folder_name: &str, file_name: &str) -> bool {
    let file = file_name.to_lowercase();
    if file == "index.md" {
        return true;
    }
    let folder = folder_name.to_lowercase();
    file == format!("{folder}.md")
        || file == format!("{folder}-brain.md")
        || (folder.ends_with("-brain") && file == format!("{folder}.md"))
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

/// Create every folder on the way to `rel_dir`, returning the deepest id.
/// Idempotent: existing rows are reused, never duplicated.
pub fn ensure_folder_chain(conn: &Connection, rel_dir: &str) -> Result<FolderId, VaultError> {
    let mut parent: Option<FolderId> = None;
    let mut walked = String::new();

    // The vault root is always folder rel_path "".
    let root: Option<FolderId> = conn
        .query_row("SELECT id FROM folder WHERE rel_path = ''", [], |r| r.get(0))
        .optional()?;
    let root = match root {
        Some(id) => id,
        None => {
            conn.execute(
                "INSERT INTO folder (parent_id, rel_path, name, brain_kind, title)
                 VALUES (NULL, '', '', 'plain', 'Cortex')",
                [],
            )?;
            conn.last_insert_rowid()
        }
    };
    parent = Some(root);

    for part in rel_dir.split('/').filter(|p| !p.is_empty()) {
        walked = if walked.is_empty() { part.to_string() } else { format!("{walked}/{part}") };
        let existing: Option<FolderId> = conn
            .query_row("SELECT id FROM folder WHERE rel_path = ?1", [&walked], |r| r.get(0))
            .optional()?;
        parent = Some(match existing {
            Some(id) => id,
            None => {
                conn.execute(
                    "INSERT INTO folder (parent_id, rel_path, name, brain_kind, title)
                     VALUES (?1, ?2, ?3, 'plain', ?4)",
                    params![parent, &walked, part, humanize_basename(part)],
                )?;
                conn.last_insert_rowid()
            }
        });
    }

    parent.ok_or_else(|| VaultError::NotFound(format!("folder chain {rel_dir}")))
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
    let title = parsed.title.clone().unwrap_or_else(|| humanize_basename(stem));
    let is_anchor = i64::from(is_anchor_name(folder_name, file_name) && !dir.is_empty());

    let existing: Option<DocId> = conn
        .query_row("SELECT id FROM doc WHERE rel_path = ?1", [&input.rel_path], |r| r.get(0))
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
            params![doc_id, &link.target, link.anchor.as_deref(), link.alias.as_deref(), link.line],
        )?;
    }
    for tag in &parsed.tags {
        conn.execute("INSERT INTO tag (doc_id, tag) VALUES (?1, ?2)", params![doc_id, tag])?;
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
        .query_row("SELECT id FROM doc WHERE rel_path = ?1", [rel_path], |r| r.get(0))
        .optional()?;
    let Some(id) = existing else { return Ok(None) };
    conn.execute("DELETE FROM doc_fts WHERE doc_id = ?1", [id])?;
    conn.execute("DELETE FROM doc WHERE id = ?1", [id])?;
    Ok(Some(id))
}

/// Recompute every folder's brain kind, title, and anchor. Cheap: one pass
/// over `folder` joined to its anchor candidates, no document bytes involved.
pub fn refresh_brain_kinds(conn: &Connection) -> Result<Vec<FolderId>, VaultError> {
    // Folders that own an anchor document, deepest path first is not needed —
    // ancestry is decided by rel_path prefix below.
    let mut stmt = conn.prepare(
        "SELECT f.id, f.rel_path, f.name, f.brain_kind,
                (SELECT d.id FROM doc d WHERE d.folder_id = f.id AND d.is_anchor = 1 LIMIT 1),
                (SELECT d.title FROM doc d WHERE d.folder_id = f.id AND d.is_anchor = 1 LIMIT 1)
         FROM folder f",
    )?;
    let rows: Vec<(FolderId, String, String, String, Option<DocId>, Option<String>)> = stmt
        .query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })?
        .collect::<Result<_, _>>()?;

    let anchored: Vec<&str> =
        rows.iter().filter(|r| r.4.is_some()).map(|r| r.1.as_str()).collect();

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
                if rel_path.is_empty() { "Cortex".to_string() } else { humanize_basename(name) }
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
```

Register in `mod.rs`:

```rust
pub mod index;
#[cfg(test)]
mod index_tests;
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::index
```

Expected: PASS, 8 tests.

- [ ] **Step 5: Format, lint, commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
git add desktop/src-tauri/src/cortex_vault
git commit -s -m "feat(cortex): index documents and derive brain structure incrementally"
```

---

### Task 5: Link resolution and read queries

**Files:**
- Modify: `desktop/src-tauri/src/cortex_vault/index.rs`
- Modify: `desktop/src-tauri/src/cortex_vault/index_tests.rs`

**Interfaces:**
- Consumes: everything from Task 4.
- Produces:
  - `pub fn resolve_links(conn: &Connection) -> Result<(), VaultError>`
  - `pub struct TreeEntry { pub id: i64, pub kind: String, pub title: String, pub child_count: i64, pub has_error: bool }` — `kind` is `"brain" | "sub_brain" | "folder" | "document"`
  - `pub fn tree_children(conn: &Connection, folder_id: Option<FolderId>) -> Result<Vec<TreeEntry>, VaultError>`
  - `pub struct DocMeta { pub id: DocId, pub title: String, pub breadcrumb: Vec<String>, pub headings: Vec<super::parser::ParsedHeading>, pub tags: Vec<String>, pub parse_error: Option<String> }`
  - `pub fn doc_meta(conn: &Connection, doc_id: DocId) -> Result<DocMeta, VaultError>`
  - `pub struct Backlink { pub doc_id: DocId, pub title: String, pub line: i64, pub alias: Option<String> }`
  - `pub fn backlinks(conn: &Connection, doc_id: DocId) -> Result<Vec<Backlink>, VaultError>`
  - `pub fn doc_rel_path(conn: &Connection, doc_id: DocId) -> Result<String, VaultError>`
  - `pub fn resolve_one_link(conn: &Connection, from_doc: DocId, target: &str) -> Result<Option<DocId>, VaultError>`

- [ ] **Step 1: Write the failing tests**

Append to `desktop/src-tauri/src/cortex_vault/index_tests.rs`:

```rust
#[test]
fn resolves_links_by_slug_case_insensitively() {
    let (_v, conn) = open();
    let target = put(&conn, "brains/vision-brain/roadmap.md", "# Roadmap\n");
    let from = put(&conn, "notes/a.md", "see [[RoadMap]]\n");
    resolve_links(&conn).expect("resolve");

    let to: Option<DocId> = conn
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| r.get(0))
        .expect("link row");
    assert_eq!(to, Some(target));
}

#[test]
fn a_same_brain_target_wins_over_a_distant_one() {
    let (_v, conn) = open();
    put(&conn, "brains/a-brain/a-brain.md", "# A\n");
    put(&conn, "brains/b-brain/b-brain.md", "# B\n");
    let near = put(&conn, "brains/a-brain/notes.md", "# Notes\n");
    let _far = put(&conn, "brains/b-brain/notes.md", "# Notes\n");
    let from = put(&conn, "brains/a-brain/index-note.md", "[[notes]]\n");
    refresh_brain_kinds(&conn).expect("refresh");
    resolve_links(&conn).expect("resolve");

    let to: Option<DocId> = conn
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| r.get(0))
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
        .query_row("SELECT to_doc FROM link WHERE from_doc = ?1", [from], |r| r.get(0))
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
        .query_row("SELECT id FROM folder WHERE rel_path = 'brains/vision-brain'", [], |r| r.get(0))
        .expect("brain id");
    let children = tree_children(&conn, Some(brain_id)).expect("children");
    let titles: Vec<_> = children.iter().map(|c| c.title.as_str()).collect();
    assert_eq!(titles, vec!["One", "Two"], "the anchor is not listed as a child");

    let brains_id: i64 = conn
        .query_row("SELECT id FROM folder WHERE rel_path = 'brains'", [], |r| r.get(0))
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
    put(&conn, "brains/products-brain/products-brain.md", "---\ntitle: Products\n---\n");
    put(&conn, "brains/products-brain/cmndr/index.md", "---\ntitle: CMNDR\n---\n");
    let leaf = put(&conn, "brains/products-brain/cmndr/spec.md", "# Spec\n## Details\n#alpha\n");
    refresh_brain_kinds(&conn).expect("refresh");

    let meta = doc_meta(&conn, leaf).expect("meta");
    assert_eq!(meta.title, "Spec");
    assert_eq!(meta.breadcrumb, vec!["Products", "CMNDR"]);
    assert_eq!(meta.headings.len(), 2);
    assert_eq!(meta.tags, vec!["alpha"]);
    assert!(
        !meta.breadcrumb.iter().any(|part| part.contains('/') || part.ends_with(".md")),
        "no raw path fragments may reach the UI"
    );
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
```

- [ ] **Step 2: Run to verify it fails**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::index
```

Expected: FAIL — `resolve_links`, `tree_children`, `doc_meta`, `backlinks` do not exist.

- [ ] **Step 3: Implement resolution and queries**

Append to `desktop/src-tauri/src/cortex_vault/index.rs`:

```rust
use serde::Serialize;

use super::parser::ParsedHeading;

/// The brain a document belongs to, as a rel_path prefix — used to prefer a
/// nearby link target over a distant one.
fn brain_prefix(rel_path: &str) -> String {
    match rel_path.rfind('/') {
        Some(at) => rel_path[..at].to_string(),
        None => String::new(),
    }
}

/// Point every link at a document where the target is unambiguous.
///
/// Preference order: a match inside the linking document's own folder subtree,
/// then a vault-wide unique match. Ambiguity and absence both leave NULL.
pub fn resolve_links(conn: &Connection) -> Result<(), VaultError> {
    let mut docs = conn.prepare("SELECT id, slug, rel_path FROM doc")?;
    let all: Vec<(DocId, String, String)> = docs
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;

    let mut links = conn.prepare("SELECT rowid, from_doc, target_raw FROM link")?;
    let pending: Vec<(i64, DocId, String)> = links
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;

    let rel_of = |id: DocId| -> String {
        all.iter().find(|d| d.0 == id).map(|d| d.2.clone()).unwrap_or_default()
    };

    for (rowid, from_doc, target_raw) in pending {
        let wanted = target_raw
            .rsplit('/')
            .next()
            .unwrap_or(&target_raw)
            .trim()
            .trim_end_matches(".md")
            .to_lowercase();
        let candidates: Vec<&(DocId, String, String)> =
            all.iter().filter(|d| d.1 == wanted && d.0 != from_doc).collect();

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
        conn.execute("UPDATE link SET to_doc = ?2 WHERE rowid = ?1", params![rowid, resolved])?;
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
            .query_row("SELECT id FROM folder WHERE rel_path = ''", [], |r| r.get(0))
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
                kind: if kind == "plain" { "folder".to_string() } else { kind },
                title: r.get(2)?,
                child_count: r.get(3)?,
                has_error: false,
            })
        })?
        .collect::<Result<_, _>>()?;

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
        .query_row("SELECT title, folder_id, parse_error FROM doc WHERE id = ?1", [doc_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .optional()?
        .ok_or_else(|| VaultError::NotFound(format!("document {doc_id}")))?;

    let mut breadcrumb = Vec::new();
    let mut cursor = Some(folder_id);
    while let Some(id) = cursor {
        let row: Option<(String, String, Option<FolderId>)> = conn
            .query_row("SELECT rel_path, title, parent_id FROM folder WHERE id = ?1", [id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })
            .optional()?;
        let Some((rel_path, folder_title, parent)) = row else { break };
        if !rel_path.is_empty() {
            breadcrumb.push(folder_title);
        }
        cursor = parent;
    }
    breadcrumb.reverse();

    let mut heading_stmt =
        conn.prepare("SELECT level, text, line FROM heading WHERE doc_id = ?1 ORDER BY line")?;
    let headings: Vec<ParsedHeading> = heading_stmt
        .query_map([doc_id], |r| {
            Ok(ParsedHeading { level: r.get(0)?, text: r.get(1)?, line: r.get(2)? })
        })?
        .collect::<Result<_, _>>()?;

    let mut tag_stmt = conn.prepare("SELECT tag FROM tag WHERE doc_id = ?1 ORDER BY tag")?;
    let tags: Vec<String> =
        tag_stmt.query_map([doc_id], |r| r.get(0))?.collect::<Result<_, _>>()?;

    Ok(DocMeta { id: doc_id, title, breadcrumb, headings, tags, parse_error })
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
            Ok(Backlink { doc_id: r.get(0)?, title: r.get(1)?, line: r.get(2)?, alias: r.get(3)? })
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// The one place a rel_path leaves the index — for reading bytes off disk.
pub fn doc_rel_path(conn: &Connection, doc_id: DocId) -> Result<String, VaultError> {
    conn.query_row("SELECT rel_path FROM doc WHERE id = ?1", [doc_id], |r| r.get(0))
        .optional()?
        .ok_or_else(|| VaultError::NotFound(format!("document {doc_id}")))
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::index
```

Expected: PASS, 15 tests.

- [ ] **Step 5: Format, lint, commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
git add desktop/src-tauri/src/cortex_vault
git commit -s -m "feat(cortex): resolve wikilinks and serve tree, meta, and backlink queries"
```

---

### Task 6: Scanner

**Files:**
- Create: `desktop/src-tauri/src/cortex_vault/scanner.rs`
- Create: `desktop/src-tauri/src/cortex_vault/scanner_tests.rs`
- Modify: `desktop/src-tauri/src/cortex_vault/mod.rs`

**Interfaces:**
- Consumes: `upsert_doc`, `remove_doc`, `refresh_brain_kinds`, `resolve_links`, `DocInput` (Tasks 4–5).
- Produces:
  - `pub const BATCH_SIZE: usize = 64;`
  - `pub struct ScanOutcome { pub changed_docs: Vec<DocId>, pub removed_docs: Vec<DocId>, pub scanned: usize, pub skipped: usize }`
  - `pub fn default_ignores() -> Vec<String>`
  - `pub fn scan_vault(conn: &mut Connection, root: &Path, ignores: &[String], on_batch: &mut dyn FnMut(&ScanOutcome)) -> Result<ScanOutcome, VaultError>`
  - `pub fn scan_paths(conn: &mut Connection, root: &Path, rel_paths: &[String]) -> Result<ScanOutcome, VaultError>`

- [ ] **Step 1: Write the failing tests**

Create `desktop/src-tauri/src/cortex_vault/scanner_tests.rs`:

```rust
use std::fs;
use std::path::Path;

use tempfile::tempdir;

use super::scanner::*;
use super::schema::open_index;

fn vault_with(files: &[(&str, &str)]) -> tempfile::TempDir {
    let dir = tempdir().expect("tempdir");
    for (rel, content) in files {
        let full = dir.path().join(rel);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).expect("mkdir");
        }
        fs::write(full, content).expect("write");
    }
    dir
}

fn scan(root: &Path) -> (rusqlite::Connection, ScanOutcome) {
    let (mut conn, _) = open_index(root).expect("open");
    let ignores = default_ignores();
    let outcome =
        scan_vault(&mut conn, root, &ignores, &mut |_| {}).expect("scan");
    (conn, outcome)
}

#[test]
fn indexes_every_markdown_file_and_ignores_the_rest() {
    let vault = vault_with(&[
        ("a.md", "# A\n"),
        ("notes/b.md", "# B\n"),
        ("notes/deep/c.md", "# C\n"),
        ("notes/pic.png", "not markdown"),
        ("readme.txt", "not markdown"),
    ]);
    let (conn, outcome) = scan(vault.path());
    assert_eq!(outcome.scanned, 3);

    let count: i64 =
        conn.query_row("SELECT count(*) FROM doc", [], |r| r.get(0)).expect("count");
    assert_eq!(count, 3);
}

#[test]
fn skips_ignored_subtrees_and_the_index_directory() {
    let vault = vault_with(&[
        ("keep.md", "# Keep\n"),
        ("node_modules/pkg/readme.md", "# No\n"),
        ("archive/old.md", "# No\n"),
        (".obsidian/config.md", "# No\n"),
        (".git/notes.md", "# No\n"),
    ]);
    let (conn, outcome) = scan(vault.path());
    assert_eq!(outcome.scanned, 1);

    let titles: Vec<String> = conn
        .prepare("SELECT title FROM doc")
        .expect("prepare")
        .query_map([], |r| r.get(0))
        .expect("query")
        .collect::<Result<_, _>>()
        .expect("collect");
    assert_eq!(titles, vec!["Keep"]);
}

#[test]
fn a_second_scan_reparses_nothing_when_nothing_changed() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    let second =
        scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.scanned, 0, "unchanged files must not be re-read");
    assert_eq!(second.skipped, 2);
}

#[test]
fn a_changed_file_is_the_only_one_reparsed() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    // Change size so the mtime granularity of the filesystem cannot hide it.
    fs::write(vault.path().join("a.md"), "# A changed and longer\n").expect("rewrite");
    let second =
        scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.scanned, 1);
    assert_eq!(second.changed_docs.len(), 1);

    let title: String = conn
        .query_row("SELECT title FROM doc WHERE rel_path = 'a.md'", [], |r| r.get(0))
        .expect("title");
    assert_eq!(title, "A changed and longer");
}

#[test]
fn a_deleted_file_is_removed_from_the_index() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    let ignores = default_ignores();
    scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("first");

    fs::remove_file(vault.path().join("b.md")).expect("delete");
    let second =
        scan_vault(&mut conn, vault.path(), &ignores, &mut |_| {}).expect("second");
    assert_eq!(second.removed_docs.len(), 1);

    let count: i64 =
        conn.query_row("SELECT count(*) FROM doc", [], |r| r.get(0)).expect("count");
    assert_eq!(count, 1);
}

#[test]
fn scan_paths_touches_only_the_named_files() {
    let vault = vault_with(&[("a.md", "# A\n"), ("b.md", "# B\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| {}).expect("first");

    fs::write(vault.path().join("a.md"), "# A2\n").expect("rewrite");
    fs::write(vault.path().join("b.md"), "# B2\n").expect("rewrite");
    let outcome =
        scan_paths(&mut conn, vault.path(), &["a.md".to_string()]).expect("targeted");
    assert_eq!(outcome.changed_docs.len(), 1);

    let b_title: String = conn
        .query_row("SELECT title FROM doc WHERE rel_path = 'b.md'", [], |r| r.get(0))
        .expect("title");
    assert_eq!(b_title, "B", "an unnamed file must not be touched");
}

#[test]
fn scan_paths_removes_files_that_no_longer_exist() {
    let vault = vault_with(&[("a.md", "# A\n")]);
    let (mut conn, _) = open_index(vault.path()).expect("open");
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| {}).expect("first");

    fs::remove_file(vault.path().join("a.md")).expect("delete");
    let outcome =
        scan_paths(&mut conn, vault.path(), &["a.md".to_string()]).expect("targeted");
    assert_eq!(outcome.removed_docs.len(), 1);
}

#[test]
fn an_unreadable_file_does_not_abort_the_scan() {
    let vault = vault_with(&[("good.md", "# Good\n"), ("bad.md", "# Bad\n")]);
    // Invalid UTF-8 bytes stand in for an unreadable document.
    fs::write(vault.path().join("bad.md"), [0xff, 0xfe, 0xfd]).expect("write bytes");

    let (conn, outcome) = scan(vault.path());
    assert!(outcome.scanned >= 1, "the good file still indexed");
    let count: i64 =
        conn.query_row("SELECT count(*) FROM doc WHERE title = 'Good'", [], |r| r.get(0))
            .expect("count");
    assert_eq!(count, 1);
}

#[test]
fn batches_report_progress_while_scanning() {
    let files: Vec<(String, String)> = (0..(BATCH_SIZE + 5))
        .map(|n| (format!("note-{n}.md"), format!("# Note {n}\n")))
        .collect();
    let refs: Vec<(&str, &str)> =
        files.iter().map(|(a, b)| (a.as_str(), b.as_str())).collect();
    let vault = vault_with(&refs);

    let (mut conn, _) = open_index(vault.path()).expect("open");
    let mut batches = 0usize;
    scan_vault(&mut conn, vault.path(), &default_ignores(), &mut |_| batches += 1)
        .expect("scan");
    assert!(batches >= 2, "a vault larger than one batch must report progress");
}
```

- [ ] **Step 2: Run to verify it fails**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::scanner
```

Expected: FAIL — `scanner` module does not exist.

- [ ] **Step 3: Implement the scanner**

Create `desktop/src-tauri/src/cortex_vault/scanner.rs`:

```rust
//! Walking the vault. The cheap check is `(mtime, size)`: a file whose stat
//! matches the index is never read, which is what makes a rescan free.

use std::collections::HashSet;
use std::path::Path;
use std::time::UNIX_EPOCH;

use rusqlite::Connection;

use super::index::{
    refresh_brain_kinds, remove_doc, resolve_links, upsert_doc, DocId, DocInput,
};
use super::VaultError;

/// Documents applied per transaction. Small enough that a delta arrives while
/// a large vault is still scanning, large enough that commits are not the cost.
pub const BATCH_SIZE: usize = 64;

/// Folder names never worth indexing. Overridable from settings; this is the
/// default, matching the legacy `NON_BRAIN_SUBTREES` list.
pub fn default_ignores() -> Vec<String> {
    [
        ".git", ".buzz", ".obsidian", ".next", "node_modules", "venv", "__pycache__",
        "dist", "build", ".worktrees", "raw", "code", "demo-wikis", "archive",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect()
}

/// What one scan changed. Identities only — never payloads.
#[derive(Debug, Default, Clone)]
pub struct ScanOutcome {
    pub changed_docs: Vec<DocId>,
    pub removed_docs: Vec<DocId>,
    /// Files actually read and parsed.
    pub scanned: usize,
    /// Files whose stat matched the index and were skipped.
    pub skipped: usize,
}

impl ScanOutcome {
    fn absorb(&mut self, other: &ScanOutcome) {
        self.changed_docs.extend(&other.changed_docs);
        self.removed_docs.extend(&other.removed_docs);
        self.scanned += other.scanned;
        self.skipped += other.skipped;
    }
}

fn mtime_ms(meta: &std::fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Every markdown file under `root`, vault-relative with forward slashes.
fn collect(root: &Path, dir: &Path, ignores: &[String], out: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(file_type) = entry.file_type() else { continue };
        if file_type.is_dir() {
            if ignores.iter().any(|i| i.eq_ignore_ascii_case(&name)) {
                continue;
            }
            collect(root, &entry.path(), ignores, out);
        } else if name.to_lowercase().ends_with(".md") {
            if let Ok(rel) = entry.path().strip_prefix(root) {
                out.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
}

/// Index one batch of relative paths inside a single transaction.
fn apply_batch(
    conn: &mut Connection,
    root: &Path,
    rel_paths: &[String],
) -> Result<ScanOutcome, VaultError> {
    let mut outcome = ScanOutcome::default();
    let tx = conn.transaction()?;
    for rel_path in rel_paths {
        let full = root.join(rel_path);
        let Ok(meta) = std::fs::metadata(&full) else {
            if let Some(id) = remove_doc(&tx, rel_path)? {
                outcome.removed_docs.push(id);
            }
            continue;
        };
        // A file we cannot decode is not fatal — it simply stays out of the index.
        let Ok(source) = std::fs::read_to_string(&full) else {
            continue;
        };
        let id = upsert_doc(
            &tx,
            &DocInput {
                rel_path: rel_path.clone(),
                mtime_ms: mtime_ms(&meta),
                size_bytes: meta.len() as i64,
                source,
            },
        )?;
        outcome.changed_docs.push(id);
        outcome.scanned += 1;
    }
    tx.commit()?;
    Ok(outcome)
}

/// Walk the whole vault, reading only files whose stat no longer matches.
///
/// `on_batch` fires after every committed batch so the UI can update while a
/// cold vault is still being indexed.
pub fn scan_vault(
    conn: &mut Connection,
    root: &Path,
    ignores: &[String],
    on_batch: &mut dyn FnMut(&ScanOutcome),
) -> Result<ScanOutcome, VaultError> {
    let mut on_disk = Vec::new();
    collect(root, root, ignores, &mut on_disk);

    let mut known = conn.prepare("SELECT rel_path, mtime_ms, size_bytes FROM doc")?;
    let indexed: Vec<(String, i64, i64)> = known
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<_, _>>()?;
    drop(known);

    let mut total = ScanOutcome::default();
    let mut stale = Vec::new();
    for rel_path in &on_disk {
        let Ok(meta) = std::fs::metadata(root.join(rel_path)) else { continue };
        let matches = indexed.iter().any(|(path, mtime, size)| {
            path == rel_path && *mtime == mtime_ms(&meta) && *size == meta.len() as i64
        });
        if matches {
            total.skipped += 1;
        } else {
            stale.push(rel_path.clone());
        }
    }

    for chunk in stale.chunks(BATCH_SIZE) {
        let outcome = apply_batch(conn, root, chunk)?;
        total.absorb(&outcome);
        on_batch(&outcome);
    }

    // Anything indexed but no longer on disk is gone.
    let present: HashSet<&String> = on_disk.iter().collect();
    let mut removals = ScanOutcome::default();
    let tx = conn.transaction()?;
    for (rel_path, _, _) in &indexed {
        if !present.contains(rel_path) {
            if let Some(id) = remove_doc(&tx, rel_path)? {
                removals.removed_docs.push(id);
            }
        }
    }
    refresh_brain_kinds(&tx)?;
    resolve_links(&tx)?;
    tx.commit()?;

    total.absorb(&removals);
    if !removals.removed_docs.is_empty() {
        on_batch(&removals);
    }
    Ok(total)
}

/// Reindex exactly the named paths — the live-watch path. Paths that no longer
/// exist are removed rather than skipped.
pub fn scan_paths(
    conn: &mut Connection,
    root: &Path,
    rel_paths: &[String],
) -> Result<ScanOutcome, VaultError> {
    let mut total = ScanOutcome::default();
    for chunk in rel_paths.chunks(BATCH_SIZE) {
        total.absorb(&apply_batch(conn, root, chunk)?);
    }
    let tx = conn.transaction()?;
    refresh_brain_kinds(&tx)?;
    resolve_links(&tx)?;
    tx.commit()?;
    Ok(total)
}
```

Register in `mod.rs`:

```rust
pub mod scanner;
#[cfg(test)]
mod scanner_tests;
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault::scanner
```

Expected: PASS, 9 tests.

If `a_second_scan_reparses_nothing_when_nothing_changed` is flaky, the filesystem's mtime granularity is coarser than a millisecond — the size check still catches real edits, so treat a same-size same-second rewrite as the known limit and note it in the module doc rather than adding a hash.

- [ ] **Step 5: Format, lint, commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
git add desktop/src-tauri/src/cortex_vault
git commit -s -m "feat(cortex): scan the vault incrementally with stat-based change detection"
```

---

### Task 7: Watcher, Tauri commands, delta events

**Files:**
- Create: `desktop/src-tauri/src/cortex_vault/watcher.rs`
- Create: `desktop/src-tauri/src/cortex_vault/api.rs`
- Modify: `desktop/src-tauri/src/cortex_vault/mod.rs`
- Modify: `desktop/src-tauri/src/lib.rs` (state + `generate_handler!`)

**Interfaces:**
- Consumes: `open_index` (Task 3), `scan_vault`, `scan_paths`, `default_ignores` (Task 6), all query functions (Task 5).
- Produces (the frontend contract — Task 8 mirrors these exactly):
  - Commands: `cortex_open_vault(path: String, ignores: Option<Vec<String>>) -> VaultStatus`, `cortex_tree(folder_id: Option<i64>) -> Vec<TreeEntry>`, `cortex_doc_meta(doc_id: i64) -> DocMeta`, `cortex_doc_content(doc_id: i64) -> String`, `cortex_backlinks(doc_id: i64) -> Vec<Backlink>`, `cortex_resolve_link(from_doc: i64, target: String) -> Option<i64>`, `cortex_close_vault() -> ()`
  - Event: `cortex://delta` carrying `CortexDelta { changed_docs: Vec<i64>, removed_docs: Vec<i64>, indexing: bool, watching: bool }`
  - `pub struct VaultStatus { pub doc_count: i64, pub indexing: bool, pub rebuilt: bool }`

- [ ] **Step 1: Write the watcher**

Create `desktop/src-tauri/src/cortex_vault/watcher.rs`:

```rust
//! Filesystem events → vault-relative markdown paths. Debounced, so an agent
//! writing eight files or a git checkout is one reindex, not eight.

use std::path::{Path, PathBuf};
use std::time::Duration;

use notify_debouncer_full::notify::RecursiveMode;
use notify_debouncer_full::{new_debouncer, DebounceEventResult, DebouncedEvent, Debouncer};

use super::VaultError;

/// Long enough to coalesce a burst, short enough to feel immediate.
const DEBOUNCE: Duration = Duration::from_millis(200);

/// Turn a batch of debounced events into the markdown paths worth reindexing.
pub fn changed_markdown_paths(
    root: &Path,
    events: &[DebouncedEvent],
    ignores: &[String],
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for event in events {
        for path in &event.paths {
            let Some(rel) = relative_markdown(root, path, ignores) else { continue };
            if !out.contains(&rel) {
                out.push(rel);
            }
        }
    }
    out
}

fn relative_markdown(root: &Path, path: &PathBuf, ignores: &[String]) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?.to_string_lossy().replace('\\', "/");
    if !rel.to_lowercase().ends_with(".md") {
        return None;
    }
    let ignored = rel
        .split('/')
        .any(|part| ignores.iter().any(|i| i.eq_ignore_ascii_case(part)));
    if ignored {
        return None;
    }
    Some(rel)
}

/// Start watching a vault. The returned debouncer must be kept alive — dropping
/// it stops the watch.
pub fn watch<F>(
    root: &Path,
    ignores: Vec<String>,
    mut on_change: F,
) -> Result<Debouncer<notify_debouncer_full::notify::RecommendedWatcher, notify_debouncer_full::RecommendedCache>, VaultError>
where
    F: FnMut(Vec<String>) + Send + 'static,
{
    let watched_root = root.to_path_buf();
    let mut debouncer = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        // A dropped batch is not fatal: the next change re-triggers the reindex.
        if let Ok(events) = result {
            let paths = changed_markdown_paths(&watched_root, &events, &ignores);
            if !paths.is_empty() {
                on_change(paths);
            }
        }
    })
    .map_err(|e| VaultError::NotFound(format!("watch init: {e}")))?;

    debouncer
        .watch(root, RecursiveMode::Recursive)
        .map_err(|e| VaultError::NotFound(format!("watch {}: {e}", root.display())))?;
    Ok(debouncer)
}
```

- [ ] **Step 2: Write the API layer**

Create `desktop/src-tauri/src/cortex_vault/api.rs`:

```rust
//! The Tauri surface. Commands answer small questions; one event channel
//! carries deltas. Nothing here ever sends the corpus.

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rusqlite::Connection;
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use super::index::{
    backlinks as query_backlinks, doc_meta as query_doc_meta, doc_rel_path, resolve_one_link,
    tree_children, Backlink, DocMeta, TreeEntry,
};
use super::scanner::{default_ignores, scan_paths, scan_vault};
use super::schema::open_index;
use super::watcher;

pub const DELTA_EVENT: &str = "cortex://delta";

/// What one change round touched. Identities only.
#[derive(Debug, Clone, Serialize)]
pub struct CortexDelta {
    pub changed_docs: Vec<i64>,
    pub removed_docs: Vec<i64>,
    /// A background scan is still running.
    pub indexing: bool,
    /// The filesystem watch is alive. False means the UI must show "not live".
    pub watching: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct VaultStatus {
    pub doc_count: i64,
    pub indexing: bool,
    /// The index was discarded and rebuilt — a full scan is running.
    pub rebuilt: bool,
}

type Watch = notify_debouncer_full::Debouncer<
    notify_debouncer_full::notify::RecommendedWatcher,
    notify_debouncer_full::RecommendedCache,
>;

struct OpenVault {
    root: PathBuf,
    conn: Connection,
    watch: Option<Watch>,
}

/// The one open vault, guarded. Held as Tauri managed state.
#[derive(Default)]
pub struct VaultHandle(Arc<Mutex<Option<OpenVault>>>);

fn locked<T>(
    handle: &VaultHandle,
    run: impl FnOnce(&mut OpenVault) -> Result<T, String>,
) -> Result<T, String> {
    let mut guard = handle.0.lock().map_err(|e| e.to_string())?;
    let vault = guard.as_mut().ok_or_else(|| "no vault is open".to_string())?;
    run(vault)
}

/// Open (or re-point) the vault: serve the existing index immediately, then
/// scan in the background and start watching.
#[tauri::command]
pub async fn cortex_open_vault(
    path: String,
    ignores: Option<Vec<String>>,
    app: AppHandle,
    state: State<'_, VaultHandle>,
) -> Result<VaultStatus, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("cortex vault not found: {path}"));
    }
    // Settings win; `default_ignores()` is only the fallback.
    let ignores = ignores.filter(|list| !list.is_empty()).unwrap_or_else(default_ignores);

    let (conn, rebuilt) = open_index(&root).map_err(String::from)?;
    let doc_count: i64 =
        conn.query_row("SELECT count(*) FROM doc", [], |r| r.get(0)).unwrap_or(0);

    {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        *guard = Some(OpenVault { root: root.clone(), conn, watch: None });
    }

    // Background scan: the tree is already serveable from the index above.
    let scan_handle = state.0.clone();
    let scan_app = app.clone();
    let scan_root = root.clone();
    let scan_ignores = ignores.clone();
    std::thread::spawn(move || {
        let ignores = scan_ignores;
        let mut emit = |changed: Vec<i64>, removed: Vec<i64>, indexing: bool| {
            let _ = scan_app.emit(
                DELTA_EVENT,
                CortexDelta { changed_docs: changed, removed_docs: removed, indexing, watching: true },
            );
        };
        if let Ok(mut guard) = scan_handle.lock() {
            if let Some(vault) = guard.as_mut() {
                let mut batches: Vec<(Vec<i64>, Vec<i64>)> = Vec::new();
                let result = scan_vault(&mut vault.conn, &scan_root, &ignores, &mut |outcome| {
                    batches.push((outcome.changed_docs.clone(), outcome.removed_docs.clone()));
                });
                drop(guard);
                for (changed, removed) in batches {
                    emit(changed, removed, true);
                }
                if result.is_ok() {
                    emit(Vec::new(), Vec::new(), false);
                }
            }
        }
    });

    // Live watch. Failure is reported through the delta's `watching` flag.
    let watch_handle = state.0.clone();
    let watch_app = app.clone();
    let watch_root = root.clone();
    let started = watcher::watch(&root, ignores.clone(), move |paths| {
        let Ok(mut guard) = watch_handle.lock() else { return };
        let Some(vault) = guard.as_mut() else { return };
        match scan_paths(&mut vault.conn, &watch_root, &paths) {
            Ok(outcome) => {
                let _ = watch_app.emit(
                    DELTA_EVENT,
                    CortexDelta {
                        changed_docs: outcome.changed_docs,
                        removed_docs: outcome.removed_docs,
                        indexing: false,
                        watching: true,
                    },
                );
            }
            Err(error) => tracing::warn!("cortex reindex failed: {error}"),
        }
    });

    match started {
        Ok(debouncer) => {
            if let Ok(mut guard) = state.0.lock() {
                if let Some(vault) = guard.as_mut() {
                    vault.watch = Some(debouncer);
                }
            }
        }
        Err(error) => {
            tracing::warn!("cortex watch failed: {error}");
            let _ = app.emit(
                DELTA_EVENT,
                CortexDelta {
                    changed_docs: Vec::new(),
                    removed_docs: Vec::new(),
                    indexing: false,
                    watching: false,
                },
            );
        }
    }

    Ok(VaultStatus { doc_count, indexing: true, rebuilt })
}

#[tauri::command]
pub async fn cortex_tree(
    folder_id: Option<i64>,
    state: State<'_, VaultHandle>,
) -> Result<Vec<TreeEntry>, String> {
    locked(&state, |vault| tree_children(&vault.conn, folder_id).map_err(String::from))
}

#[tauri::command]
pub async fn cortex_doc_meta(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<DocMeta, String> {
    locked(&state, |vault| query_doc_meta(&vault.conn, doc_id).map_err(String::from))
}

#[tauri::command]
pub async fn cortex_doc_content(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<String, String> {
    locked(&state, |vault| {
        let rel = doc_rel_path(&vault.conn, doc_id).map_err(String::from)?;
        // Reading is scoped to the vault: rel_path came out of the index, which
        // only ever stored paths produced by stripping the vault root.
        std::fs::read_to_string(vault.root.join(&rel))
            .map_err(|e| format!("read {rel}: {e}"))
    })
}

#[tauri::command]
pub async fn cortex_backlinks(
    doc_id: i64,
    state: State<'_, VaultHandle>,
) -> Result<Vec<Backlink>, String> {
    locked(&state, |vault| query_backlinks(&vault.conn, doc_id).map_err(String::from))
}

#[tauri::command]
pub async fn cortex_resolve_link(
    from_doc: i64,
    target: String,
    state: State<'_, VaultHandle>,
) -> Result<Option<i64>, String> {
    locked(&state, |vault| {
        resolve_one_link(&vault.conn, from_doc, &target).map_err(String::from)
    })
}

#[tauri::command]
pub async fn cortex_close_vault(state: State<'_, VaultHandle>) -> Result<(), String> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    *guard = None; // drops the watcher and closes the connection
    Ok(())
}
```

Register in `mod.rs`:

```rust
pub mod api;
pub mod watcher;
```

- [ ] **Step 3: Wire into the app**

In `desktop/src-tauri/src/lib.rs`, add the managed state next to the other `.manage(...)` calls:

```rust
.manage(crate::cortex_vault::api::VaultHandle::default())
```

And add to the `tauri::generate_handler![...]` list, next to the existing `watch_cortex` entry:

```rust
            crate::cortex_vault::api::cortex_open_vault,
            crate::cortex_vault::api::cortex_tree,
            crate::cortex_vault::api::cortex_doc_meta,
            crate::cortex_vault::api::cortex_doc_content,
            crate::cortex_vault::api::cortex_backlinks,
            crate::cortex_vault::api::cortex_resolve_link,
            crate::cortex_vault::api::cortex_close_vault,
```

- [ ] **Step 4: Verify the whole crate builds and every test passes**

```bash
cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault
cargo clippy --manifest-path desktop/src-tauri/Cargo.toml -- -D warnings
```

Expected: PASS, 37 tests across parser, schema, index, scanner. Clippy clean.

If the `Debouncer<...>` type alias does not compile, read the concrete signature from the existing `watch_cortex` in `desktop/src-tauri/src/commands/cortex.rs:480` — it already stores a debouncer in Tauri state and is the authority on the generic parameters for this version of `notify-debouncer-full`.

- [ ] **Step 5: Commit**

```bash
cargo fmt --manifest-path desktop/src-tauri/Cargo.toml
git add desktop/src-tauri/src/cortex_vault desktop/src-tauri/src/lib.rs
git commit -s -m "feat(cortex): expose the vault index over Tauri with delta events"
```

---

### Task 8: Typed IPC client

**Files:**
- Create: `desktop/src/features/cortex/ipc/types.ts`
- Create: `desktop/src/features/cortex/ipc/vaultClient.ts`
- Create: `desktop/src/features/cortex/ipc/vaultClient.test.mjs`

**Interfaces:**
- Consumes: the Tauri commands and `cortex://delta` event from Task 7.
- Produces:
  - Types `TreeEntry`, `DocMeta`, `Backlink`, `CortexDelta`, `VaultStatus`, `DocId`, `FolderId`
  - `export function createVaultClient(invoke, listen): VaultClient` — injectable for tests
  - `export const vaultClient: VaultClient` — the production instance bound to Tauri

Note: frontend tests are `node:test` + `node:assert/strict`, importing `.ts` directly (see `desktop/src/features/brain/ui/brainViewState.test.mjs`). Run with `pnpm test`.

- [ ] **Step 1: Write the types**

Create `desktop/src/features/cortex/ipc/types.ts`:

```ts
/** Mirrors the serde structs in src-tauri/src/cortex_vault. */

export type DocId = number;
export type FolderId = number;

export type TreeEntryKind = "brain" | "sub_brain" | "folder" | "document";

export type TreeEntry = {
  id: number;
  kind: TreeEntryKind;
  /** Resolved display title. Never a path. */
  title: string;
  /** Folders: visible children. Documents: 0. */
  childCount: number;
  hasError: boolean;
};

export type Heading = {
  level: number;
  text: string;
  /** One-based line in the source. */
  line: number;
};

export type DocMeta = {
  id: DocId;
  title: string;
  /** Ancestor folder titles, root excluded. Never path fragments. */
  breadcrumb: string[];
  headings: Heading[];
  tags: string[];
  parseError: string | null;
};

export type Backlink = {
  docId: DocId;
  title: string;
  line: number;
  alias: string | null;
};

export type CortexDelta = {
  changedDocs: DocId[];
  removedDocs: DocId[];
  /** A background scan is still running. */
  indexing: boolean;
  /** False means the filesystem watch is dead — the UI shows "not live". */
  watching: boolean;
};

export type VaultStatus = {
  docCount: number;
  indexing: boolean;
  rebuilt: boolean;
};
```

- [ ] **Step 2: Write the failing test**

Create `desktop/src/features/cortex/ipc/vaultClient.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { createVaultClient } from "./vaultClient.ts";

function stubInvoke(responses) {
  const calls = [];
  const invoke = async (command, args) => {
    calls.push({ command, args });
    if (!(command in responses)) throw new Error(`unexpected command ${command}`);
    return responses[command];
  };
  return { invoke, calls };
}

const noopListen = async () => () => {};

test("openVault passes the path and camel-cases the status", async () => {
  const { invoke, calls } = stubInvoke({
    cortex_open_vault: { doc_count: 622, indexing: true, rebuilt: false },
  });
  const client = createVaultClient(invoke, noopListen);

  const status = await client.openVault("/vault", ["archive"]);

  assert.deepEqual(calls, [
    { command: "cortex_open_vault", args: { path: "/vault", ignores: ["archive"] } },
  ]);
  assert.deepEqual(status, { docCount: 622, indexing: true, rebuilt: false });
});

test("tree camel-cases entries and passes a null folder for the root", async () => {
  const { invoke, calls } = stubInvoke({
    cortex_tree: [
      { id: 1, kind: "brain", title: "Vision", child_count: 4, has_error: false },
      { id: 9, kind: "document", title: "Note", child_count: 0, has_error: true },
    ],
  });
  const client = createVaultClient(invoke, noopListen);

  const rows = await client.tree(null);

  assert.deepEqual(calls[0].args, { folderId: null });
  assert.deepEqual(rows, [
    { id: 1, kind: "brain", title: "Vision", childCount: 4, hasError: false },
    { id: 9, kind: "document", title: "Note", childCount: 0, hasError: true },
  ]);
});

test("docMeta camel-cases the parse error and keeps breadcrumb titles", async () => {
  const { invoke } = stubInvoke({
    cortex_doc_meta: {
      id: 7,
      title: "Spec",
      breadcrumb: ["Products", "CMNDR"],
      headings: [{ level: 1, text: "Spec", line: 1 }],
      tags: ["alpha"],
      parse_error: "frontmatter: bad",
    },
  });
  const client = createVaultClient(invoke, noopListen);

  const meta = await client.docMeta(7);

  assert.equal(meta.parseError, "frontmatter: bad");
  assert.deepEqual(meta.breadcrumb, ["Products", "CMNDR"]);
  assert.deepEqual(meta.headings, [{ level: 1, text: "Spec", line: 1 }]);
});

test("backlinks camel-case docId and preserve a null alias", async () => {
  const { invoke } = stubInvoke({
    cortex_backlinks: [{ doc_id: 3, title: "Source", line: 12, alias: null }],
  });
  const client = createVaultClient(invoke, noopListen);

  assert.deepEqual(await client.backlinks(7), [
    { docId: 3, title: "Source", line: 12, alias: null },
  ]);
});

test("onDelta camel-cases the payload and returns the unsubscribe", async () => {
  let handler;
  let stopped = false;
  const listen = async (event, fn) => {
    assert.equal(event, "cortex://delta");
    handler = fn;
    return () => {
      stopped = true;
    };
  };
  const client = createVaultClient(async () => null, listen);

  const seen = [];
  const stop = await client.onDelta((delta) => seen.push(delta));
  handler({
    payload: { changed_docs: [1, 2], removed_docs: [], indexing: true, watching: true },
  });

  assert.deepEqual(seen, [
    { changedDocs: [1, 2], removedDocs: [], indexing: true, watching: true },
  ]);
  stop();
  assert.equal(stopped, true);
});
```

- [ ] **Step 3: Run to verify it fails**

```bash
pnpm --dir desktop test 2>&1 | grep -A3 vaultClient
```

Expected: FAIL — `vaultClient.ts` does not exist.

- [ ] **Step 4: Implement the client**

Create `desktop/src/features/cortex/ipc/vaultClient.ts`:

```ts
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";

import type {
  Backlink,
  CortexDelta,
  DocId,
  DocMeta,
  FolderId,
  TreeEntry,
  VaultStatus,
} from "./types";

const DELTA_EVENT = "cortex://delta";

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>;
type Listen = (
  event: string,
  handler: (message: { payload: unknown }) => void,
) => Promise<() => void>;

export type VaultClient = {
  openVault(path: string, ignores: string[]): Promise<VaultStatus>;
  closeVault(): Promise<void>;
  tree(folderId: FolderId | null): Promise<TreeEntry[]>;
  docMeta(docId: DocId): Promise<DocMeta>;
  docContent(docId: DocId): Promise<string>;
  backlinks(docId: DocId): Promise<Backlink[]>;
  resolveLink(fromDoc: DocId, target: string): Promise<DocId | null>;
  onDelta(handler: (delta: CortexDelta) => void): Promise<() => void>;
};

/**
 * Rust speaks snake_case; the UI speaks camelCase. Converting here means no
 * component ever sees a serde field name.
 */
function toTreeEntry(raw: Record<string, unknown>): TreeEntry {
  return {
    id: raw.id as number,
    kind: raw.kind as TreeEntry["kind"],
    title: raw.title as string,
    childCount: raw.child_count as number,
    hasError: Boolean(raw.has_error),
  };
}

function toDocMeta(raw: Record<string, unknown>): DocMeta {
  return {
    id: raw.id as number,
    title: raw.title as string,
    breadcrumb: raw.breadcrumb as string[],
    headings: raw.headings as DocMeta["headings"],
    tags: raw.tags as string[],
    parseError: (raw.parse_error as string | null) ?? null,
  };
}

function toBacklink(raw: Record<string, unknown>): Backlink {
  return {
    docId: raw.doc_id as number,
    title: raw.title as string,
    line: raw.line as number,
    alias: (raw.alias as string | null) ?? null,
  };
}

function toDelta(raw: Record<string, unknown>): CortexDelta {
  return {
    changedDocs: (raw.changed_docs as number[]) ?? [],
    removedDocs: (raw.removed_docs as number[]) ?? [],
    indexing: Boolean(raw.indexing),
    watching: Boolean(raw.watching),
  };
}

/** Injectable factory — tests pass stubs, production passes Tauri. */
export function createVaultClient(invoke: Invoke, listen: Listen): VaultClient {
  return {
    async openVault(path, ignores) {
      const raw = (await invoke("cortex_open_vault", { path, ignores })) as Record<
        string,
        unknown
      >;
      return {
        docCount: raw.doc_count as number,
        indexing: Boolean(raw.indexing),
        rebuilt: Boolean(raw.rebuilt),
      };
    },
    async closeVault() {
      await invoke("cortex_close_vault");
    },
    async tree(folderId) {
      const rows = (await invoke("cortex_tree", { folderId })) as Record<string, unknown>[];
      return rows.map(toTreeEntry);
    },
    async docMeta(docId) {
      return toDocMeta((await invoke("cortex_doc_meta", { docId })) as Record<string, unknown>);
    },
    async docContent(docId) {
      return (await invoke("cortex_doc_content", { docId })) as string;
    },
    async backlinks(docId) {
      const rows = (await invoke("cortex_backlinks", { docId })) as Record<string, unknown>[];
      return rows.map(toBacklink);
    },
    async resolveLink(fromDoc, target) {
      return (await invoke("cortex_resolve_link", { fromDoc, target })) as DocId | null;
    },
    async onDelta(handler) {
      return listen(DELTA_EVENT, (message) =>
        handler(toDelta(message.payload as Record<string, unknown>)),
      );
    },
  };
}

/** The production client. */
export const vaultClient: VaultClient = createVaultClient(
  tauriInvoke as Invoke,
  tauriListen as unknown as Listen,
);
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
pnpm --dir desktop test 2>&1 | grep -E "vaultClient|pass |fail "
```

Expected: PASS, 5 tests.

- [ ] **Step 6: Commit**

```bash
pnpm --dir desktop exec biome check --write src/features/cortex
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): add the typed vault IPC client"
```

---

### Task 9: Stores and delta merge

**Files:**
- Create: `desktop/src/features/cortex/store/treeStore.ts`
- Create: `desktop/src/features/cortex/store/workspaceStore.ts`
- Create: `desktop/src/features/cortex/store/docStore.ts`
- Create: `desktop/src/features/cortex/store/applyDelta.ts`
- Create: `desktop/src/features/cortex/store/stores.test.mjs`

**Interfaces:**
- Consumes: types from Task 8.
- Produces:
  - `createTreeState()`, `expandFolder`, `collapseFolder`, `setChildren`, `invalidateFolders`, `visibleRows`
  - `createWorkspaceState()`, `openDoc`, `closeTab`, `focusTab`, `splitPane`, `serializeWorkspace`, `deserializeWorkspace`
  - `createDocCache(limit)`, `putDoc`, `getDoc`, `dropDocs`
  - `applyDelta(state, delta)` returning `{ tree, workspace, docs, closedTabs }`

- [ ] **Step 1: Write the failing tests**

Create `desktop/src/features/cortex/store/stores.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { applyDelta } from "./applyDelta.ts";
import { createDocCache, dropDocs, getDoc, putDoc } from "./docStore.ts";
import {
  collapseFolder,
  createTreeState,
  expandFolder,
  invalidateFolders,
  setChildren,
  visibleRows,
} from "./treeStore.ts";
import {
  closeTab,
  createWorkspaceState,
  deserializeWorkspace,
  focusTab,
  openDoc,
  serializeWorkspace,
  splitPane,
} from "./workspaceStore.ts";

const brain = { id: 1, kind: "brain", title: "Vision", childCount: 2, hasError: false };
const doc = (id, title) => ({ id, kind: "document", title, childCount: 0, hasError: false });

test("the tree flattens only expanded folders", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  assert.deepEqual(
    visibleRows(state).map((r) => [r.entry.title, r.depth]),
    [["Vision", 0]],
  );

  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One"), doc(10, "Two")]);
  assert.deepEqual(
    visibleRows(state).map((r) => [r.entry.title, r.depth]),
    [
      ["Vision", 0],
      ["One", 1],
      ["Two", 1],
    ],
  );

  state = collapseFolder(state, 1);
  assert.equal(visibleRows(state).length, 1);
});

test("collapsing keeps loaded children so re-expanding does not re-query", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One")]);
  state = collapseFolder(state, 1);
  state = expandFolder(state, 1);

  assert.equal(visibleRows(state).length, 2);
  assert.equal(state.pendingFolders.length, 0, "no refetch was requested");
});

test("invalidating a folder marks it for refetch without dropping the tree", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One")]);

  state = invalidateFolders(state, [1]);
  assert.deepEqual(state.pendingFolders, [1]);
  assert.equal(visibleRows(state).length, 2, "stale rows stay visible until the refetch lands");
});

test("opening a document twice focuses the existing tab", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = openDoc(state, 8);
  state = openDoc(state, 7);

  const pane = state.panes[state.focusedPaneId];
  assert.deepEqual(pane.tabs, [7, 8]);
  assert.equal(pane.activeTab, 7);
});

test("closing the active tab focuses its neighbour", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = openDoc(state, 8);
  state = openDoc(state, 9);
  state = focusTab(state, 8);
  state = closeTab(state, 8);

  const pane = state.panes[state.focusedPaneId];
  assert.deepEqual(pane.tabs, [7, 9]);
  assert.equal(pane.activeTab, 9);
});

test("a split creates a second pane and focuses it", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = splitPane(state, "vertical");

  assert.equal(Object.keys(state.panes).length, 2);
  assert.notEqual(state.focusedPaneId, Object.keys(state.panes)[0]);
});

test("the workspace round-trips through serialization", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = splitPane(state, "horizontal");
  state = openDoc(state, 8);

  const restored = deserializeWorkspace(serializeWorkspace(state));
  assert.deepEqual(restored.panes, state.panes);
  assert.equal(restored.focusedPaneId, state.focusedPaneId);
});

test("corrupt persisted workspace state falls back to a fresh workspace", () => {
  const restored = deserializeWorkspace("{not json");
  assert.equal(Object.keys(restored.panes).length, 1);
});

test("the doc cache evicts the least recently used entry", () => {
  let cache = createDocCache(2);
  cache = putDoc(cache, 1, "one");
  cache = putDoc(cache, 2, "two");
  cache = getDoc(cache, 1).cache;
  cache = putDoc(cache, 3, "three");

  assert.equal(getDoc(cache, 1).content, "one", "recently read stays");
  assert.equal(getDoc(cache, 2).content, null, "least recently used was evicted");
  assert.equal(getDoc(cache, 3).content, "three");
});

test("a delta invalidates the folders of changed docs and evicts their content", () => {
  let tree = createTreeState();
  tree = setChildren(tree, null, [brain]);
  tree = expandFolder(tree, 1);
  tree = setChildren(tree, 1, [doc(9, "One")]);

  let workspace = createWorkspaceState();
  workspace = openDoc(workspace, 9);

  let docs = createDocCache(8);
  docs = putDoc(docs, 9, "old content");

  const next = applyDelta(
    { tree, workspace, docs },
    { changedDocs: [9], removedDocs: [], indexing: false, watching: true },
  );

  assert.deepEqual(next.tree.pendingFolders, [1], "the owning folder refetches");
  assert.equal(getDoc(next.docs, 9).content, null, "stale content was evicted");
  assert.deepEqual(next.closedTabs, [], "the tab stays open and reloads");
});

test("a removed document closes its tabs and leaves the rest alone", () => {
  let workspace = createWorkspaceState();
  workspace = openDoc(workspace, 7);
  workspace = openDoc(workspace, 9);

  let tree = createTreeState();
  tree = setChildren(tree, null, [brain]);
  tree = expandFolder(tree, 1);
  tree = setChildren(tree, 1, [doc(9, "One")]);

  const next = applyDelta(
    { tree, workspace, docs: createDocCache(8) },
    { changedDocs: [], removedDocs: [9], indexing: false, watching: true },
  );

  const pane = next.workspace.panes[next.workspace.focusedPaneId];
  assert.deepEqual(pane.tabs, [7]);
  assert.deepEqual(next.closedTabs, [9]);
});

test("an empty delta returns the same object references", () => {
  const state = {
    tree: createTreeState(),
    workspace: createWorkspaceState(),
    docs: createDocCache(8),
  };
  const next = applyDelta(state, {
    changedDocs: [],
    removedDocs: [],
    indexing: true,
    watching: true,
  });

  assert.equal(next.tree, state.tree, "no re-render may be triggered by an idle delta");
  assert.equal(next.workspace, state.workspace);
  assert.equal(next.docs, state.docs);
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
pnpm --dir desktop test 2>&1 | grep -E "stores|Cannot find"
```

Expected: FAIL — the store modules do not exist.

- [ ] **Step 3: Implement `treeStore.ts`**

Create `desktop/src/features/cortex/store/treeStore.ts`:

```ts
import type { FolderId, TreeEntry } from "../ipc/types";

/** A flattened, renderable row. Depth drives indentation, nothing else. */
export type TreeRow = {
  entry: TreeEntry;
  depth: number;
  parentId: FolderId | null;
};

export type TreeState = {
  /** Children per folder id; the vault root is keyed `null`. */
  childrenByFolder: ReadonlyMap<FolderId | null, readonly TreeEntry[]>;
  expanded: ReadonlySet<FolderId>;
  /** Folders whose children are stale and must be refetched. */
  pendingFolders: readonly FolderId[];
};

export function createTreeState(): TreeState {
  return { childrenByFolder: new Map(), expanded: new Set(), pendingFolders: [] };
}

export function setChildren(
  state: TreeState,
  folderId: FolderId | null,
  entries: readonly TreeEntry[],
): TreeState {
  const childrenByFolder = new Map(state.childrenByFolder);
  childrenByFolder.set(folderId, entries);
  return {
    ...state,
    childrenByFolder,
    pendingFolders: state.pendingFolders.filter((id) => id !== folderId),
  };
}

export function expandFolder(state: TreeState, folderId: FolderId): TreeState {
  if (state.expanded.has(folderId)) return state;
  const expanded = new Set(state.expanded);
  expanded.add(folderId);
  return { ...state, expanded };
}

export function collapseFolder(state: TreeState, folderId: FolderId): TreeState {
  if (!state.expanded.has(folderId)) return state;
  const expanded = new Set(state.expanded);
  expanded.delete(folderId);
  // Children are kept: re-expanding must not cost a round trip.
  return { ...state, expanded };
}

/** Mark folders stale. Their rows stay visible until the refetch lands. */
export function invalidateFolders(
  state: TreeState,
  folderIds: readonly FolderId[],
): TreeState {
  const pending = new Set(state.pendingFolders);
  for (const id of folderIds) {
    if (state.childrenByFolder.has(id)) pending.add(id);
  }
  if (pending.size === state.pendingFolders.length) return state;
  return { ...state, pendingFolders: [...pending] };
}

/** Which folder owns a document, or null if it is not in a loaded slice. */
export function folderOfDoc(state: TreeState, docId: number): FolderId | null {
  for (const [folderId, entries] of state.childrenByFolder) {
    if (entries.some((e) => e.kind === "document" && e.id === docId)) {
      return folderId;
    }
  }
  return null;
}

/**
 * Flatten to exactly the rows the explorer draws. Collapsed subtrees cost
 * nothing — this is what keeps the DOM at ~40 nodes regardless of vault size.
 */
export function visibleRows(state: TreeState): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (folderId: FolderId | null, depth: number) => {
    for (const entry of state.childrenByFolder.get(folderId) ?? []) {
      rows.push({ entry, depth, parentId: folderId });
      const isFolder = entry.kind !== "document";
      if (isFolder && state.expanded.has(entry.id)) {
        walk(entry.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return rows;
}
```

- [ ] **Step 4: Implement `workspaceStore.ts`**

Create `desktop/src/features/cortex/store/workspaceStore.ts`:

```ts
import type { DocId } from "../ipc/types";

export type PaneId = string;

export type Pane = {
  id: PaneId;
  tabs: DocId[];
  activeTab: DocId | null;
  /** How this pane was split off from its predecessor. */
  orientation: "root" | "vertical" | "horizontal";
};

export type WorkspaceState = {
  panes: Record<PaneId, Pane>;
  paneOrder: PaneId[];
  focusedPaneId: PaneId;
  contextPanelCollapsed: boolean;
};

const ROOT_PANE: PaneId = "pane-0";

export function createWorkspaceState(): WorkspaceState {
  return {
    panes: { [ROOT_PANE]: { id: ROOT_PANE, tabs: [], activeTab: null, orientation: "root" } },
    paneOrder: [ROOT_PANE],
    focusedPaneId: ROOT_PANE,
    contextPanelCollapsed: false,
  };
}

function withPane(state: WorkspaceState, pane: Pane): WorkspaceState {
  return { ...state, panes: { ...state.panes, [pane.id]: pane } };
}

/** Open a document in the focused pane, reusing an existing tab for it. */
export function openDoc(state: WorkspaceState, docId: DocId): WorkspaceState {
  const pane = state.panes[state.focusedPaneId];
  const tabs = pane.tabs.includes(docId) ? pane.tabs : [...pane.tabs, docId];
  return withPane(state, { ...pane, tabs, activeTab: docId });
}

export function focusTab(state: WorkspaceState, docId: DocId): WorkspaceState {
  const pane = state.panes[state.focusedPaneId];
  if (!pane.tabs.includes(docId)) return state;
  return withPane(state, { ...pane, activeTab: docId });
}

/** Close a tab in every pane holding it. Focus moves to the neighbour. */
export function closeTab(state: WorkspaceState, docId: DocId): WorkspaceState {
  let next = state;
  for (const paneId of state.paneOrder) {
    const pane = next.panes[paneId];
    const at = pane.tabs.indexOf(docId);
    if (at === -1) continue;
    const tabs = pane.tabs.filter((id) => id !== docId);
    const activeTab =
      pane.activeTab === docId ? (tabs[at] ?? tabs[at - 1] ?? null) : pane.activeTab;
    next = withPane(next, { ...pane, tabs, activeTab });
  }
  return next;
}

export function splitPane(
  state: WorkspaceState,
  orientation: "vertical" | "horizontal",
): WorkspaceState {
  const id: PaneId = `pane-${state.paneOrder.length}`;
  const pane: Pane = { id, tabs: [], activeTab: null, orientation };
  return {
    ...state,
    panes: { ...state.panes, [id]: pane },
    paneOrder: [...state.paneOrder, id],
    focusedPaneId: id,
  };
}

export function toggleContextPanel(state: WorkspaceState): WorkspaceState {
  return { ...state, contextPanelCollapsed: !state.contextPanelCollapsed };
}

export function serializeWorkspace(state: WorkspaceState): string {
  return JSON.stringify(state);
}

/** Restore a persisted workspace. Anything unreadable yields a fresh one. */
export function deserializeWorkspace(raw: string | null): WorkspaceState {
  if (!raw) return createWorkspaceState();
  try {
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed?.panes || !parsed.panes[parsed.focusedPaneId]) {
      return createWorkspaceState();
    }
    return parsed;
  } catch {
    return createWorkspaceState();
  }
}
```

- [ ] **Step 5: Implement `docStore.ts`**

Create `desktop/src/features/cortex/store/docStore.ts`:

```ts
import type { DocId } from "../ipc/types";

/**
 * Document bodies live here and nowhere else. The hard cap is what keeps the
 * heap flat regardless of how long a session runs.
 */
export type DocCache = {
  entries: ReadonlyMap<DocId, string>;
  /** Least recently used first. */
  order: readonly DocId[];
  limit: number;
};

export function createDocCache(limit = 32): DocCache {
  return { entries: new Map(), order: [], limit };
}

export function putDoc(cache: DocCache, docId: DocId, content: string): DocCache {
  const entries = new Map(cache.entries);
  entries.set(docId, content);
  const order = [...cache.order.filter((id) => id !== docId), docId];
  while (order.length > cache.limit) {
    const evicted = order.shift();
    if (evicted !== undefined) entries.delete(evicted);
  }
  return { ...cache, entries, order };
}

/** Read and mark as recently used. Returns the cache so the caller can store it. */
export function getDoc(cache: DocCache, docId: DocId): { content: string | null; cache: DocCache } {
  const content = cache.entries.get(docId);
  if (content === undefined) return { content: null, cache };
  const order = [...cache.order.filter((id) => id !== docId), docId];
  return { content, cache: { ...cache, order } };
}

export function dropDocs(cache: DocCache, docIds: readonly DocId[]): DocCache {
  if (docIds.length === 0) return cache;
  const drop = new Set(docIds);
  if (![...drop].some((id) => cache.entries.has(id))) return cache;
  const entries = new Map(cache.entries);
  for (const id of drop) entries.delete(id);
  return { ...cache, entries, order: cache.order.filter((id) => !drop.has(id)) };
}
```

- [ ] **Step 6: Implement `applyDelta.ts`**

Create `desktop/src/features/cortex/store/applyDelta.ts`:

```ts
import type { CortexDelta, DocId } from "../ipc/types";
import { type DocCache, dropDocs } from "./docStore";
import { folderOfDoc, invalidateFolders, type TreeState } from "./treeStore";
import { closeTab, type WorkspaceState } from "./workspaceStore";

export type CortexState = {
  tree: TreeState;
  workspace: WorkspaceState;
  docs: DocCache;
};

export type DeltaResult = CortexState & {
  /** Tabs closed because their document is gone — the UI reports these. */
  closedTabs: DocId[];
};

/**
 * One delta, one targeted set of invalidations.
 *
 * Object identity is preserved wherever nothing changed, so an idle delta
 * during a background scan cannot trigger a render.
 */
export function applyDelta(state: CortexState, delta: CortexDelta): DeltaResult {
  const touched = [...delta.changedDocs, ...delta.removedDocs];
  if (touched.length === 0) {
    return { ...state, closedTabs: [] };
  }

  const folders = new Set<number>();
  for (const docId of touched) {
    const folderId = folderOfDoc(state.tree, docId);
    if (folderId !== null) folders.add(folderId);
  }
  const tree = invalidateFolders(state.tree, [...folders]);

  let workspace = state.workspace;
  const closedTabs: DocId[] = [];
  for (const docId of delta.removedDocs) {
    const next = closeTab(workspace, docId);
    if (next !== workspace) closedTabs.push(docId);
    workspace = next;
  }

  // Changed documents keep their tab but lose their cached body, so the pane
  // re-reads on next render. Removed documents lose both.
  const docs = dropDocs(state.docs, touched);

  return { tree, workspace, docs, closedTabs };
}
```

- [ ] **Step 7: Run tests to verify they pass**

```bash
pnpm --dir desktop test 2>&1 | tail -20
```

Expected: PASS, 12 store tests plus the 5 from Task 8.

- [ ] **Step 8: Commit**

```bash
pnpm --dir desktop exec biome check --write src/features/cortex
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): add tree, workspace, and document stores with targeted delta merge"
```

---

### Task 10: Vault session hook

**Files:**
- Create: `desktop/src/features/cortex/store/useVaultSession.ts`
- Create: `desktop/src/features/cortex/store/useVaultSession.test.mjs`
- Create: `desktop/src/features/cortex/lib/cortexSettings.ts`

**Interfaces:**
- Consumes: `vaultClient` (Task 8), all stores (Task 9).
- Produces:
  - `export type VaultSession = { state: CortexState; status: "loading" | "ready" | "error" | "empty"; message: string | null; watching: boolean; indexing: boolean; expand(id): void; collapse(id): void; open(docId): void; closeTab(docId): void; focusTab(docId): void; split(orientation): void; toggleContext(): void }`
  - `export function useVaultSession(client = vaultClient): VaultSession`
  - `export function reduceSession(session, action)` — the pure core, which is what the test exercises
  - `getCortexVaultPath()`, `setCortexVaultPath(path)`, `getCortexUiEnabled()`, `setCortexUiEnabled(on)`, `getCortexIgnores()`, `setCortexIgnores(list)`, `DEFAULT_IGNORES`

The React hook is a thin wrapper; the reducer holds the logic so it can be tested without a DOM.

- [ ] **Step 1: Write the settings module**

Create `desktop/src/features/cortex/lib/cortexSettings.ts`:

```ts
/**
 * Cortex-screen settings. Deliberately localStorage, matching the existing
 * `features/brain/lib/cortexPath.ts` — this phase adds no settings backend.
 */

const PATH_KEY = "cortex.vaultPath";
const UI_KEY = "cortex.newUi";
const IGNORES_KEY = "cortex.ignores";

/**
 * Folder names kept out of the index. Configuration, not hard-wired logic —
 * the Rust side falls back to the same list when this is empty.
 */
export const DEFAULT_IGNORES = [
  ".git",
  ".buzz",
  ".obsidian",
  ".next",
  "node_modules",
  "venv",
  "__pycache__",
  "dist",
  "build",
  ".worktrees",
  "raw",
  "code",
  "demo-wikis",
  "archive",
];

export function getCortexIgnores(): string[] {
  try {
    const raw = localStorage.getItem(IGNORES_KEY);
    if (!raw) return DEFAULT_IGNORES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((v) => typeof v === "string")
      ? parsed
      : DEFAULT_IGNORES;
  } catch {
    return DEFAULT_IGNORES;
  }
}

export function setCortexIgnores(ignores: readonly string[]): void {
  try {
    localStorage.setItem(IGNORES_KEY, JSON.stringify(ignores));
  } catch {
    // A blocked localStorage is not worth failing the screen over.
  }
}

/** Falls back to the legacy brain path so an existing setup keeps working. */
export function getCortexVaultPath(): string {
  try {
    return localStorage.getItem(PATH_KEY) || localStorage.getItem("brain.cortexPath") || "";
  } catch {
    return "";
  }
}

export function setCortexVaultPath(path: string): void {
  try {
    localStorage.setItem(PATH_KEY, path.trim());
  } catch {
    // A blocked localStorage is not worth failing the screen over.
  }
}

/** Which Brain implementation the route renders. Defaults to the new one. */
export function getCortexUiEnabled(): boolean {
  try {
    return localStorage.getItem(UI_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setCortexUiEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(UI_KEY, enabled ? "1" : "0");
  } catch {
    // Ignored, as above.
  }
}
```

- [ ] **Step 2: Write the failing test**

Create `desktop/src/features/cortex/store/useVaultSession.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { createDocCache } from "./docStore.ts";
import { createInitialSession, reduceSession } from "./useVaultSession.ts";
import { createTreeState } from "./treeStore.ts";
import { createWorkspaceState } from "./workspaceStore.ts";

const brain = { id: 1, kind: "brain", title: "Vision", childCount: 1, hasError: false };
const note = { id: 9, kind: "document", title: "One", childCount: 0, hasError: false };

test("a vault with documents becomes ready", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 622, indexing: true, rebuilt: false },
  });
  assert.equal(session.status, "ready");
  assert.equal(session.indexing, true);
});

test("an empty vault reports empty rather than an endless spinner", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 0, indexing: false, rebuilt: true },
  });
  assert.equal(session.status, "empty");
});

test("an open failure surfaces the message instead of hanging", () => {
  let session = createInitialSession();
  session = reduceSession(session, { type: "error", message: "cortex vault not found: /nope" });
  assert.equal(session.status, "error");
  assert.match(session.message, /not found/);
});

test("a dead watcher flips watching to false without changing status", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 3, indexing: false, rebuilt: false },
  });
  session = reduceSession(session, {
    type: "delta",
    delta: { changedDocs: [], removedDocs: [], indexing: false, watching: false },
  });
  assert.equal(session.watching, false);
  assert.equal(session.status, "ready");
});

test("children land in the tree and clear the pending flag", () => {
  let session = createInitialSession();
  session = reduceSession(session, { type: "children", folderId: null, entries: [brain] });
  session = reduceSession(session, { type: "expand", folderId: 1 });
  session = reduceSession(session, { type: "children", folderId: 1, entries: [note] });

  assert.equal(session.state.tree.pendingFolders.length, 0);
  assert.equal(session.state.tree.childrenByFolder.get(1).length, 1);
});

test("opening a document adds a tab and requests its content", () => {
  let session = createInitialSession();
  session = reduceSession(session, { type: "open", docId: 9 });
  const pane = session.state.workspace.panes[session.state.workspace.focusedPaneId];
  assert.deepEqual(pane.tabs, [9]);
  assert.equal(pane.activeTab, 9);
});

test("a delta for an open document evicts its content so the pane reloads", () => {
  let session = createInitialSession();
  session = reduceSession(session, { type: "children", folderId: null, entries: [brain] });
  session = reduceSession(session, { type: "expand", folderId: 1 });
  session = reduceSession(session, { type: "children", folderId: 1, entries: [note] });
  session = reduceSession(session, { type: "open", docId: 9 });
  session = reduceSession(session, { type: "content", docId: 9, content: "old" });
  session = reduceSession(session, {
    type: "delta",
    delta: { changedDocs: [9], removedDocs: [], indexing: false, watching: true },
  });

  assert.equal(session.state.docs.entries.has(9), false);
  assert.deepEqual(session.state.tree.pendingFolders, [1]);
});

test("an idle delta does not replace the state object", () => {
  let session = createInitialSession();
  const before = session.state;
  session = reduceSession(session, {
    type: "delta",
    delta: { changedDocs: [], removedDocs: [], indexing: true, watching: true },
  });
  assert.equal(session.state, before, "an idle delta must not cause a render");
});

test("the initial session starts from empty stores", () => {
  const session = createInitialSession();
  assert.deepEqual(session.state.tree, createTreeState());
  assert.deepEqual(session.state.workspace, createWorkspaceState());
  assert.deepEqual(session.state.docs, createDocCache(32));
});
```

- [ ] **Step 3: Run to verify it fails**

```bash
pnpm --dir desktop test 2>&1 | grep -E "useVaultSession|Cannot find"
```

Expected: FAIL — `useVaultSession.ts` does not exist.

- [ ] **Step 4: Implement the reducer and hook**

Create `desktop/src/features/cortex/store/useVaultSession.ts`:

```ts
import { useCallback, useEffect, useReducer, useRef } from "react";

import { getCortexIgnores, getCortexVaultPath } from "../lib/cortexSettings";
import type { CortexDelta, DocId, FolderId, TreeEntry, VaultStatus } from "../ipc/types";
import { type VaultClient, vaultClient } from "../ipc/vaultClient";
import { applyDelta, type CortexState } from "./applyDelta";
import { createDocCache, putDoc } from "./docStore";
import { createTreeState, expandFolder, collapseFolder, setChildren } from "./treeStore";
import {
  closeTab as closeTabIn,
  createWorkspaceState,
  focusTab as focusTabIn,
  openDoc,
  splitPane,
  toggleContextPanel,
} from "./workspaceStore";

export type SessionStatus = "loading" | "ready" | "error" | "empty";

export type Session = {
  state: CortexState;
  status: SessionStatus;
  message: string | null;
  watching: boolean;
  indexing: boolean;
  /** Documents whose tab closed because the file disappeared. */
  closedTabs: DocId[];
};

export type SessionAction =
  | { type: "status"; status: VaultStatus }
  | { type: "error"; message: string }
  | { type: "delta"; delta: CortexDelta }
  | { type: "children"; folderId: FolderId | null; entries: TreeEntry[] }
  | { type: "content"; docId: DocId; content: string }
  | { type: "expand"; folderId: FolderId }
  | { type: "collapse"; folderId: FolderId }
  | { type: "open"; docId: DocId }
  | { type: "focus"; docId: DocId }
  | { type: "close"; docId: DocId }
  | { type: "split"; orientation: "vertical" | "horizontal" }
  | { type: "toggleContext" };

export function createInitialSession(): Session {
  return {
    state: {
      tree: createTreeState(),
      workspace: createWorkspaceState(),
      docs: createDocCache(32),
    },
    status: "loading",
    message: null,
    watching: true,
    indexing: false,
    closedTabs: [],
  };
}

export function reduceSession(session: Session, action: SessionAction): Session {
  switch (action.type) {
    case "status":
      return {
        ...session,
        status: action.status.docCount === 0 && !action.status.indexing ? "empty" : "ready",
        indexing: action.status.indexing,
        message: null,
      };
    case "error":
      return { ...session, status: "error", message: action.message };
    case "delta": {
      const merged = applyDelta(session.state, action.delta);
      const state =
        merged.tree === session.state.tree &&
        merged.workspace === session.state.workspace &&
        merged.docs === session.state.docs
          ? session.state
          : { tree: merged.tree, workspace: merged.workspace, docs: merged.docs };
      return {
        ...session,
        state,
        watching: action.delta.watching,
        indexing: action.delta.indexing,
        closedTabs: merged.closedTabs,
      };
    }
    case "children":
      return {
        ...session,
        state: {
          ...session.state,
          tree: setChildren(session.state.tree, action.folderId, action.entries),
        },
      };
    case "content":
      return {
        ...session,
        state: { ...session.state, docs: putDoc(session.state.docs, action.docId, action.content) },
      };
    case "expand":
      return {
        ...session,
        state: { ...session.state, tree: expandFolder(session.state.tree, action.folderId) },
      };
    case "collapse":
      return {
        ...session,
        state: { ...session.state, tree: collapseFolder(session.state.tree, action.folderId) },
      };
    case "open":
      return {
        ...session,
        state: { ...session.state, workspace: openDoc(session.state.workspace, action.docId) },
      };
    case "focus":
      return {
        ...session,
        state: { ...session.state, workspace: focusTabIn(session.state.workspace, action.docId) },
      };
    case "close":
      return {
        ...session,
        state: { ...session.state, workspace: closeTabIn(session.state.workspace, action.docId) },
      };
    case "split":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: splitPane(session.state.workspace, action.orientation),
        },
      };
    case "toggleContext":
      return {
        ...session,
        state: { ...session.state, workspace: toggleContextPanel(session.state.workspace) },
      };
    default:
      return session;
  }
}

/**
 * Own the vault lifecycle: open, subscribe to deltas, fetch on demand, close.
 *
 * Fetches are driven by what the tree says it needs (`pendingFolders`) and by
 * which tabs are active — never by walking the corpus.
 */
export function useVaultSession(client: VaultClient = vaultClient) {
  const [session, dispatch] = useReducer(reduceSession, undefined, createInitialSession);
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    const path = getCortexVaultPath();
    if (!path) {
      dispatch({ type: "error", message: "No Cortex vault configured." });
      return;
    }
    let disposed = false;
    let stopDelta: (() => void) | undefined;

    void (async () => {
      try {
        const status = await client.openVault(path, getCortexIgnores());
        if (disposed) return;
        dispatch({ type: "status", status });
        const entries = await client.tree(null);
        if (disposed) return;
        dispatch({ type: "children", folderId: null, entries });
        stopDelta = await client.onDelta((delta) => dispatch({ type: "delta", delta }));
        if (disposed) stopDelta();
      } catch (error) {
        if (!disposed) {
          dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
        }
      }
    })();

    return () => {
      disposed = true;
      stopDelta?.();
      void client.closeVault();
    };
  }, [client]);

  // Fetch the children of any folder that is expanded-but-unloaded or stale.
  const { tree, workspace, docs } = session.state;
  useEffect(() => {
    const wanted: (FolderId | null)[] = [
      ...tree.pendingFolders,
      ...[...tree.expanded].filter((id) => !tree.childrenByFolder.has(id)),
    ];
    for (const folderId of wanted) {
      const key = `tree:${folderId}`;
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      void client
        .tree(folderId)
        .then((entries) => dispatch({ type: "children", folderId, entries }))
        .catch(() => {})
        .finally(() => inFlight.current.delete(key));
    }
  }, [tree, client]);

  // Fetch the content of every active tab that is not cached.
  useEffect(() => {
    for (const paneId of workspace.paneOrder) {
      const docId = workspace.panes[paneId]?.activeTab;
      if (docId == null || docs.entries.has(docId)) continue;
      const key = `doc:${docId}`;
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      void client
        .docContent(docId)
        .then((content) => dispatch({ type: "content", docId, content }))
        .catch(() => {})
        .finally(() => inFlight.current.delete(key));
    }
  }, [workspace, docs, client]);

  return {
    ...session,
    expand: useCallback((folderId: FolderId) => dispatch({ type: "expand", folderId }), []),
    collapse: useCallback((folderId: FolderId) => dispatch({ type: "collapse", folderId }), []),
    open: useCallback((docId: DocId) => dispatch({ type: "open", docId }), []),
    focusTab: useCallback((docId: DocId) => dispatch({ type: "focus", docId }), []),
    closeTab: useCallback((docId: DocId) => dispatch({ type: "close", docId }), []),
    split: useCallback(
      (orientation: "vertical" | "horizontal") => dispatch({ type: "split", orientation }),
      [],
    ),
    toggleContext: useCallback(() => dispatch({ type: "toggleContext" }), []),
  };
}
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
pnpm --dir desktop test 2>&1 | tail -20
```

Expected: PASS, 9 new tests.

- [ ] **Step 6: Commit**

```bash
pnpm --dir desktop exec biome check --write src/features/cortex
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): drive the vault session from a pure reducer"
```

---

### Task 11: Explorer

**Files:**
- Create: `desktop/src/features/cortex/ui/ExplorerRow.tsx`
- Create: `desktop/src/features/cortex/ui/Explorer.tsx`

**Interfaces:**
- Consumes: `visibleRows`, `TreeRow` (Task 9); `useVaultSession` shape (Task 10); `shared/ui/VirtualizedList`.
- Produces: `<Explorer rows activeDocId onToggle onOpen />` and `<ExplorerRow />`.

- [ ] **Step 1: Write the row**

Create `desktop/src/features/cortex/ui/ExplorerRow.tsx`:

```tsx
import { AlertCircle, ChevronRight, FileText, Folder } from "lucide-react";
import { memo } from "react";

import { cn } from "@/shared/lib/cn";
import type { TreeRow } from "../store/treeStore";

export type ExplorerRowProps = {
  row: TreeRow;
  expanded: boolean;
  active: boolean;
  onToggle: (folderId: number) => void;
  onOpen: (docId: number) => void;
};

/** Brain, sub-brain, plain folder, document — four looks, one row. */
function icon(kind: TreeRow["entry"]["kind"]) {
  if (kind === "brain") {
    return <span aria-hidden className="size-2 rounded-full bg-primary" />;
  }
  if (kind === "sub_brain") {
    return <span aria-hidden className="size-2 rounded-full border border-primary" />;
  }
  if (kind === "folder") {
    return <Folder aria-hidden className="size-3.5 text-muted-foreground" />;
  }
  return <FileText aria-hidden className="size-3.5 text-muted-foreground" />;
}

/**
 * Memoized so a virtualizer scroll re-renders only rows entering the window.
 * Every prop is a primitive or a stable callback — see the React.memo note in
 * AGENTS.md § Common Gotchas.
 */
export const ExplorerRow = memo(function ExplorerRow({
  row,
  expanded,
  active,
  onToggle,
  onOpen,
}: ExplorerRowProps) {
  const { entry, depth } = row;
  const isFolder = entry.kind !== "document";

  return (
    <button
      type="button"
      data-testid={`cortex-row-${entry.id}`}
      onClick={() => (isFolder ? onToggle(entry.id) : onOpen(entry.id))}
      // Indentation is the only place depth is used; there is no path anywhere.
      style={{ paddingInlineStart: `${0.5 + depth * 0.75}rem` }}
      className={cn(
        "flex w-full items-center gap-2 rounded-md py-1 pe-2 text-start text-sm",
        "hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none",
        active && "bg-accent text-accent-foreground",
      )}
    >
      {isFolder ? (
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-90",
          )}
        />
      ) : (
        <span aria-hidden className="size-3.5 shrink-0" />
      )}
      <span className="shrink-0">{icon(entry.kind)}</span>
      <span className="truncate">{entry.title}</span>
      {entry.hasError ? (
        <AlertCircle aria-label="This document has a parse error" className="size-3 text-destructive" />
      ) : null}
      {isFolder && entry.childCount > 0 ? (
        <span className="ms-auto text-2xs text-muted-foreground">{entry.childCount}</span>
      ) : null}
    </button>
  );
});
```

- [ ] **Step 2: Write the explorer**

Create `desktop/src/features/cortex/ui/Explorer.tsx`:

```tsx
import { useCallback, useMemo } from "react";

import { VirtualizedList } from "@/shared/ui/VirtualizedList";
import type { TreeState } from "../store/treeStore";
import { visibleRows } from "../store/treeStore";
import { ExplorerRow } from "./ExplorerRow";

export type ExplorerProps = {
  tree: TreeState;
  activeDocId: number | null;
  onExpand: (folderId: number) => void;
  onCollapse: (folderId: number) => void;
  onOpen: (docId: number) => void;
};

/**
 * The Cortex tree. Only expanded subtrees are flattened, and only the visible
 * window of that flat list is in the DOM — at 622 documents that is ~40 nodes.
 */
export function Explorer({ tree, activeDocId, onExpand, onCollapse, onOpen }: ExplorerProps) {
  const rows = useMemo(() => visibleRows(tree), [tree]);

  // Must be stable: an inline arrow would defeat ExplorerRow's React.memo and
  // re-render every visible row on each scroll tick (AGENTS.md § Gotchas #7).
  const toggle = useCallback(
    (folderId: number) =>
      tree.expanded.has(folderId) ? onCollapse(folderId) : onExpand(folderId),
    [tree.expanded, onCollapse, onExpand],
  );

  if (rows.length === 0) {
    return (
      <p className="px-3 py-2 text-muted-foreground text-xs">Nothing indexed yet.</p>
    );
  }

  return (
    <nav aria-label="Cortex" className="h-full overflow-hidden px-1 py-2">
      <VirtualizedList
        items={rows}
        getItemKey={(row) => `${row.entry.kind}-${row.entry.id}`}
        estimateSize={28}
        renderItem={(row) => (
          <ExplorerRow
            row={row}
            expanded={tree.expanded.has(row.entry.id)}
            active={row.entry.kind === "document" && row.entry.id === activeDocId}
            onToggle={toggle}
            onOpen={onOpen}
          />
        )}
      />
    </nav>
  );
}
```

- [ ] **Step 3: Verify the VirtualizedList contract**

Read `desktop/src/shared/ui/VirtualizedList.tsx` and confirm the props used above (`items`, `getItemKey`, `estimateSize`, `renderItem`) match the current signature. If the component requires a `scrollRef` or renders its own container differently, adapt the call — do not change the shared component.

- [ ] **Step 4: Typecheck and lint**

```bash
pnpm --dir desktop typecheck
pnpm --dir desktop exec biome check --write src/features/cortex
pnpm --dir desktop check:px-text
```

Expected: all clean. `check:px-text` must pass — the row uses `text-sm` and `text-2xs`, both rem tokens.

- [ ] **Step 5: Commit**

```bash
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): add the virtualized Cortex explorer"
```

---

### Task 12: Panes, tabs, and the document view

**Files:**
- Create: `desktop/src/features/cortex/ui/DocumentPane.tsx`
- Create: `desktop/src/features/cortex/ui/PaneArea.tsx`
- Create: `desktop/src/features/cortex/lib/wikilink.ts`
- Create: `desktop/src/features/cortex/lib/wikilink.test.mjs`

**Interfaces:**
- Consumes: `Pane`, `WorkspaceState` (Task 9); `DocMeta` (Task 8); `vaultClient.resolveLink`.
- Produces: `<PaneArea />`, `<DocumentPane />`, `wikilinkTargets(markdown)`, `stripWikilinks(markdown, resolved)`.

- [ ] **Step 1: Write the failing wikilink test**

Create `desktop/src/features/cortex/lib/wikilink.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { stripWikilinks, wikilinkTargets } from "./wikilink.ts";

test("collects every wikilink target once", () => {
  const targets = wikilinkTargets("[[A]] then [[B|alias]] then [[A]] and [[C#head]]");
  assert.deepEqual(targets, ["A", "B", "C"]);
});

test("a resolved link renders as its alias, an unresolved one as dimmed text", () => {
  const markdown = "see [[Vision|the vision]] and [[Ghost]]";
  const rendered = stripWikilinks(markdown, new Map([["Vision", 12]]));

  assert.match(rendered, /\[the vision\]\(cortex:\/\/doc\/12\)/);
  assert.match(rendered, /`Ghost`/, "an unresolved link must not become a link");
});

test("a resolved link without an alias renders as its target", () => {
  const rendered = stripWikilinks("[[Roadmap]]", new Map([["Roadmap", 3]]));
  assert.match(rendered, /\[Roadmap\]\(cortex:\/\/doc\/3\)/);
});

test("wikilinks inside code fences are left alone", () => {
  const markdown = "```\n[[NotALink]]\n```\n[[Real]]";
  const rendered = stripWikilinks(markdown, new Map([["Real", 1]]));

  assert.match(rendered, /\[\[NotALink\]\]/, "the fence content is untouched");
  assert.match(rendered, /\[Real\]\(cortex:\/\/doc\/1\)/);
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
pnpm --dir desktop test 2>&1 | grep -E "wikilink|Cannot find"
```

Expected: FAIL — `wikilink.ts` does not exist.

- [ ] **Step 3: Implement the wikilink helper**

Create `desktop/src/features/cortex/lib/wikilink.ts`:

```ts
/**
 * Wikilinks are not markdown. Rewrite them into ordinary links before the
 * shared markdown renderer sees the document, so no renderer change is needed.
 */

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g;

/** In-app link scheme. `DocumentPane` intercepts clicks on these. */
export const DOC_SCHEME = "cortex://doc/";

function splitFences(markdown: string): { text: string; fenced: boolean }[] {
  const parts: { text: string; fenced: boolean }[] = [];
  let fenced = false;
  let buffer: string[] = [];
  for (const line of markdown.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      parts.push({ text: buffer.join("\n"), fenced });
      buffer = [line];
      fenced = !fenced;
      continue;
    }
    buffer.push(line);
  }
  parts.push({ text: buffer.join("\n"), fenced });
  return parts;
}

/** Every distinct link target in a document, in order of first appearance. */
export function wikilinkTargets(markdown: string): string[] {
  const seen: string[] = [];
  for (const part of splitFences(markdown)) {
    if (part.fenced) continue;
    for (const match of part.text.matchAll(WIKI_LINK)) {
      const target = match[1].trim();
      if (!seen.includes(target)) seen.push(target);
    }
  }
  return seen;
}

/**
 * Rewrite wikilinks: resolved targets become `cortex://doc/<id>` links,
 * unresolved ones become inline code so they read as dimmed, unclickable text.
 */
export function stripWikilinks(markdown: string, resolved: ReadonlyMap<string, number>): string {
  return splitFences(markdown)
    .map((part) => {
      if (part.fenced) return part.text;
      return part.text.replace(WIKI_LINK, (whole, rawTarget: string, alias?: string) => {
        const target = rawTarget.trim();
        const docId = resolved.get(target);
        if (docId === undefined) return `\`${target}\``;
        return `[${alias?.trim() || target}](${DOC_SCHEME}${docId})`;
      });
    })
    .join("");
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
pnpm --dir desktop test 2>&1 | grep -E "wikilink"
```

Expected: PASS, 4 tests.

- [ ] **Step 5: Write the document pane**

Create `desktop/src/features/cortex/ui/DocumentPane.tsx`:

```tsx
import { AlertCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Markdown } from "@/shared/ui/markdown";
import type { DocMeta } from "../ipc/types";
import { vaultClient } from "../ipc/vaultClient";
import { DOC_SCHEME, stripWikilinks, wikilinkTargets } from "../lib/wikilink";

export type DocumentPaneProps = {
  docId: number;
  content: string | null;
  onOpen: (docId: number) => void;
};

/**
 * One document, read-only. Phase 3 replaces the body with CodeMirror; the
 * breadcrumb, wikilink handling, and loading contract stay as they are.
 */
export function DocumentPane({ docId, content, onOpen }: DocumentPaneProps) {
  const [meta, setMeta] = useState<DocMeta | null>(null);
  const [resolved, setResolved] = useState<ReadonlyMap<string, number>>(new Map());

  useEffect(() => {
    let disposed = false;
    setMeta(null);
    void vaultClient
      .docMeta(docId)
      .then((next) => {
        if (!disposed) setMeta(next);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId]);

  const targets = useMemo(() => (content ? wikilinkTargets(content) : []), [content]);

  useEffect(() => {
    let disposed = false;
    if (targets.length === 0) {
      setResolved(new Map());
      return;
    }
    void Promise.all(
      targets.map(async (target) => [target, await vaultClient.resolveLink(docId, target)] as const),
    )
      .then((pairs) => {
        if (disposed) return;
        const map = new Map<string, number>();
        for (const [target, id] of pairs) {
          if (id !== null) map.set(target, id);
        }
        setResolved(map);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId, targets]);

  const rendered = useMemo(
    () => (content ? stripWikilinks(content, resolved) : ""),
    [content, resolved],
  );

  if (!content) {
    return <div className="p-6 text-muted-foreground text-sm">Loading…</div>;
  }

  return (
    <article
      className="h-full overflow-auto px-8 py-6"
      onClick={(event) => {
        // Intercept in-app document links; everything else behaves normally.
        const anchor = (event.target as HTMLElement).closest("a");
        const href = anchor?.getAttribute("href");
        if (!href?.startsWith(DOC_SCHEME)) return;
        event.preventDefault();
        const next = Number(href.slice(DOC_SCHEME.length));
        if (Number.isFinite(next)) onOpen(next);
      }}
    >
      {meta ? (
        <header className="mb-4">
          <p className="text-2xs text-muted-foreground">{meta.breadcrumb.join(" › ")}</p>
          <h1 className="mt-1 font-semibold text-xl">{meta.title}</h1>
          {meta.parseError ? (
            <p className="mt-2 flex items-center gap-1.5 text-destructive text-xs">
              <AlertCircle aria-hidden className="size-3.5" />
              {meta.parseError}
            </p>
          ) : null}
        </header>
      ) : null}
      <Markdown content={rendered} />
    </article>
  );
}
```

Check the export name and props of `desktop/src/shared/ui/markdown.tsx` before wiring it — if the component is not named `Markdown` or takes a different prop than `content`, adapt this call rather than the shared component.

- [ ] **Step 6: Write the pane area**

Create `desktop/src/features/cortex/ui/PaneArea.tsx`:

```tsx
import { X } from "lucide-react";

import { cn } from "@/shared/lib/cn";
import type { DocCache } from "../store/docStore";
import { type Pane, type WorkspaceState } from "../store/workspaceStore";
import { DocumentPane } from "./DocumentPane";

export type PaneAreaProps = {
  workspace: WorkspaceState;
  docs: DocCache;
  titles: ReadonlyMap<number, string>;
  onOpen: (docId: number) => void;
  onFocusTab: (docId: number) => void;
  onCloseTab: (docId: number) => void;
};

function TabStrip({
  pane,
  titles,
  onFocusTab,
  onCloseTab,
}: {
  pane: Pane;
  titles: ReadonlyMap<number, string>;
  onFocusTab: (docId: number) => void;
  onCloseTab: (docId: number) => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-border border-b px-1">
      {pane.tabs.map((docId) => (
        <div
          key={docId}
          className={cn(
            "flex items-center gap-1 rounded-t-md px-2 py-1 text-xs",
            pane.activeTab === docId ? "bg-accent text-accent-foreground" : "text-muted-foreground",
          )}
        >
          <button type="button" className="max-w-40 truncate" onClick={() => onFocusTab(docId)}>
            {titles.get(docId) ?? "Untitled"}
          </button>
          <button type="button" aria-label="Close tab" onClick={() => onCloseTab(docId)}>
            <X aria-hidden className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Panes side by side. Only the active tab of each pane renders — inactive tabs
 * keep their identity in the store but hold no DOM (Obsidian's deferred views).
 */
export function PaneArea({
  workspace,
  docs,
  titles,
  onOpen,
  onFocusTab,
  onCloseTab,
}: PaneAreaProps) {
  const panes = workspace.paneOrder.map((id) => workspace.panes[id]).filter(Boolean);
  const stacked = panes.some((pane) => pane.orientation === "horizontal");

  return (
    <div className={cn("flex h-full min-w-0", stacked ? "flex-col" : "flex-row")}>
      {panes.map((pane) => (
        <section
          key={pane.id}
          className={cn(
            "flex min-w-0 flex-1 flex-col",
            pane.id !== workspace.paneOrder[0] && (stacked ? "border-t" : "border-s"),
            "border-border",
          )}
        >
          <TabStrip
            pane={pane}
            titles={titles}
            onFocusTab={onFocusTab}
            onCloseTab={onCloseTab}
          />
          <div className="min-h-0 flex-1">
            {pane.activeTab === null ? (
              <p className="p-6 text-muted-foreground text-sm">No document open.</p>
            ) : (
              <DocumentPane
                docId={pane.activeTab}
                content={docs.entries.get(pane.activeTab) ?? null}
                onOpen={onOpen}
              />
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
```

- [ ] **Step 7: Typecheck, lint, commit**

```bash
pnpm --dir desktop typecheck
pnpm --dir desktop exec biome check --write src/features/cortex
pnpm --dir desktop check:px-text
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): render documents in deferred panes with resolved wikilinks"
```

---

### Task 13: Context panel, quick switcher, command palette

**Files:**
- Create: `desktop/src/features/cortex/ui/ContextPanel.tsx`
- Create: `desktop/src/features/cortex/ui/QuickSwitcher.tsx`
- Create: `desktop/src/features/cortex/ui/CommandPalette.tsx`
- Create: `desktop/src/features/cortex/lib/fuzzy.ts`
- Create: `desktop/src/features/cortex/lib/fuzzy.test.mjs`

**Interfaces:**
- Consumes: `vaultClient.backlinks`, `vaultClient.docMeta` (Task 8); `visibleRows` (Task 9).
- Produces: `<ContextPanel docId onOpen />`, `<QuickSwitcher open entries onPick onClose />`, `<CommandPalette open commands onClose />`, `rankByTitle(query, entries)`, `type RankableEntry = { id: number; title: string; context: string }`, `type CortexCommand = RankableEntry & { run: () => void }`.

- [ ] **Step 1: Write the failing fuzzy test**

Create `desktop/src/features/cortex/lib/fuzzy.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { rankByTitle } from "./fuzzy.ts";

const entries = [
  { id: 1, title: "Vision Brain", context: "Cortex" },
  { id: 2, title: "Product Roadmap", context: "Products" },
  { id: 3, title: "Revenue Ops", context: "Sales" },
];

test("an empty query returns everything in the original order", () => {
  assert.deepEqual(rankByTitle("", entries).map((e) => e.id), [1, 2, 3]);
});

test("a prefix match outranks a later match", () => {
  assert.deepEqual(rankByTitle("r", entries).map((e) => e.id), [2, 3, 1]);
});

test("subsequence matching finds acronyms", () => {
  assert.deepEqual(rankByTitle("prm", entries).map((e) => e.id), [2]);
});

test("matching is case-insensitive and drops non-matches", () => {
  assert.deepEqual(rankByTitle("VISION", entries).map((e) => e.id), [1]);
});

test("the context is searched too, so a brain name finds its documents", () => {
  assert.deepEqual(rankByTitle("sales", entries).map((e) => e.id), [3]);
});
```

- [ ] **Step 2: Run to verify it fails, then implement**

```bash
pnpm --dir desktop test 2>&1 | grep -E "fuzzy|Cannot find"
```

Expected: FAIL. Then create `desktop/src/features/cortex/lib/fuzzy.ts`:

```ts
export type RankableEntry = {
  id: number;
  title: string;
  /** Brain or sub-brain title — searched alongside the document title. */
  context: string;
};

/** Position of the subsequence match, or -1. Lower is a better match. */
function subsequenceScore(haystack: string, needle: string): number {
  let at = 0;
  let first = -1;
  for (const char of needle) {
    const found = haystack.indexOf(char, at);
    if (found === -1) return -1;
    if (first === -1) first = found;
    at = found + 1;
  }
  return first;
}

/**
 * Rank by title, falling back to the containing brain. Deliberately simple:
 * at a few hundred documents this runs in well under a frame.
 */
export function rankByTitle<T extends RankableEntry>(query: string, entries: readonly T[]): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...entries];

  const scored: { entry: T; score: number }[] = [];
  for (const entry of entries) {
    const title = entry.title.toLowerCase();
    const context = entry.context.toLowerCase();
    const titleScore = subsequenceScore(title, needle);
    const contextScore = subsequenceScore(context, needle);
    if (titleScore === -1 && contextScore === -1) continue;
    // A title hit always beats a context hit; earlier hits beat later ones.
    const score = titleScore !== -1 ? titleScore : 1000 + contextScore;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => a.score - b.score);
  return scored.map((s) => s.entry);
}
```

Run again: PASS, 5 tests.

- [ ] **Step 3: Write the context panel**

Create `desktop/src/features/cortex/ui/ContextPanel.tsx`:

```tsx
import { useEffect, useState } from "react";

import type { Backlink, DocMeta } from "../ipc/types";
import { vaultClient } from "../ipc/vaultClient";

export type ContextPanelProps = {
  docId: number | null;
  onOpen: (docId: number) => void;
};

/** Backlinks and outline. Each is one index lookup — never a scan. */
export function ContextPanel({ docId, onOpen }: ContextPanelProps) {
  const [links, setLinks] = useState<Backlink[]>([]);
  const [meta, setMeta] = useState<DocMeta | null>(null);

  useEffect(() => {
    let disposed = false;
    if (docId === null) {
      setLinks([]);
      setMeta(null);
      return;
    }
    void Promise.all([vaultClient.backlinks(docId), vaultClient.docMeta(docId)])
      .then(([nextLinks, nextMeta]) => {
        if (disposed) return;
        setLinks(nextLinks);
        setMeta(nextMeta);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [docId]);

  if (docId === null) {
    return <p className="p-3 text-muted-foreground text-xs">No document open.</p>;
  }

  return (
    <div className="flex h-full flex-col gap-4 overflow-auto p-3">
      <section>
        <h2 className="mb-1.5 font-medium text-2xs text-muted-foreground uppercase tracking-wide">
          Linked from
        </h2>
        {links.length === 0 ? (
          <p className="text-muted-foreground text-xs">Nothing links here yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {links.map((link) => (
              <li key={`${link.docId}-${link.line}`}>
                <button
                  type="button"
                  className="w-full truncate rounded px-1 py-0.5 text-start text-xs hover:bg-accent/60"
                  onClick={() => onOpen(link.docId)}
                >
                  {link.alias ?? link.title}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-1.5 font-medium text-2xs text-muted-foreground uppercase tracking-wide">
          Outline
        </h2>
        {!meta || meta.headings.length === 0 ? (
          <p className="text-muted-foreground text-xs">No headings.</p>
        ) : (
          <ul className="space-y-0.5">
            {meta.headings.map((heading) => (
              <li
                key={`${heading.line}-${heading.text}`}
                style={{ paddingInlineStart: `${(heading.level - 1) * 0.6}rem` }}
                className="truncate text-muted-foreground text-xs"
              >
                {heading.text}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
```

- [ ] **Step 4: Write the quick switcher**

Create `desktop/src/features/cortex/ui/QuickSwitcher.tsx`:

```tsx
import { useMemo, useState } from "react";

import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { type RankableEntry, rankByTitle } from "../lib/fuzzy";

export type QuickSwitcherProps = {
  open: boolean;
  entries: readonly RankableEntry[];
  onPick: (docId: number) => void;
  onClose: () => void;
};

/** Cmd+O. Searches document titles and the brain each belongs to. */
export function QuickSwitcher({ open, entries, onPick, onClose }: QuickSwitcherProps) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => rankByTitle(query, entries).slice(0, 30), [query, entries]);

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-lg p-0">
        <Input
          autoFocus
          value={query}
          placeholder="Go to document…"
          onChange={(event) => setQuery(event.target.value)}
          className="border-0 border-border border-b"
        />
        <ul className="max-h-80 overflow-auto p-1">
          {results.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-start hover:bg-accent/60"
                onClick={() => {
                  onPick(entry.id);
                  onClose();
                }}
              >
                <span className="truncate text-sm">{entry.title}</span>
                <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
                  {entry.context}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-2 py-3 text-muted-foreground text-xs">No match.</li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 5: Write the command palette**

Buzz has no command palette today (`grep -rn "CommandPalette\|cmdk" desktop/src` returns nothing), so this is a Cortex-local one built on the same dialog and ranker as the quick switcher — no new dependency.

Create `desktop/src/features/cortex/ui/CommandPalette.tsx`:

```tsx
import { useMemo, useState } from "react";

import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { rankByTitle } from "../lib/fuzzy";

export type CortexCommand = {
  id: number;
  title: string;
  /** Grouping label shown on the right — "View", "Panes", "Index". */
  context: string;
  run: () => void;
};

export type CommandPaletteProps = {
  open: boolean;
  commands: readonly CortexCommand[];
  onClose: () => void;
};

/** Cmd+P. Same ranker as the quick switcher, actions instead of documents. */
export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => rankByTitle(query, commands), [query, commands]);

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-lg p-0">
        <Input
          autoFocus
          value={query}
          placeholder="Run a command…"
          onChange={(event) => setQuery(event.target.value)}
          className="border-0 border-border border-b"
        />
        <ul className="max-h-80 overflow-auto p-1">
          {results.map((command) => (
            <li key={command.id}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-start hover:bg-accent/60"
                onClick={() => {
                  command.run();
                  onClose();
                }}
              >
                <span className="truncate text-sm">{command.title}</span>
                <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
                  {command.context}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 ? (
            <li className="px-2 py-3 text-muted-foreground text-xs">No command matches.</li>
          ) : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
```

`CortexCommand` satisfies `RankableEntry` (it has `id`, `title`, `context`), so `rankByTitle` needs no change.

- [ ] **Step 6: Typecheck, lint, commit**

```bash
pnpm --dir desktop typecheck
pnpm --dir desktop exec biome check --write src/features/cortex
pnpm --dir desktop check:px-text
git add desktop/src/features/cortex
git commit -s -m "feat(cortex): add backlinks, outline, quick switcher, and command palette"
```

---

### Task 14: Screen root, route switch, and the performance gate

**Files:**
- Create: `desktop/src/features/cortex/ui/CortexScreen.tsx`
- Modify: `desktop/src/app/routes/brain.tsx`
- Create: `desktop/tests/e2e/cortex-perf.spec.ts`
- Modify: `desktop/playwright.config.ts`
- Modify: `docs/superpowers/specs/2026-08-01-cortex-vault-workspace-design.md` (record measured numbers)

**Interfaces:**
- Consumes: everything from Tasks 10–13.
- Produces: the mounted screen and a CI-enforced performance gate.

- [ ] **Step 1: Write the screen root**

Create `desktop/src/features/cortex/ui/CortexScreen.tsx`:

```tsx
import { Brain, PanelRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/shared/ui/button";
import { visibleRows } from "../store/treeStore";
import { useVaultSession } from "../store/useVaultSession";
import { CommandPalette, type CortexCommand } from "./CommandPalette";
import { ContextPanel } from "./ContextPanel";
import { Explorer } from "./Explorer";
import { PaneArea } from "./PaneArea";
import { QuickSwitcher } from "./QuickSwitcher";

function EmptyState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="grid h-full place-items-center bg-background px-6 text-center">
      <div>
        <Brain aria-hidden className="mx-auto size-8 text-muted-foreground/60" />
        <h2 className="mt-3 font-medium text-sm">{title}</h2>
        {detail ? <p className="mt-1 text-muted-foreground text-xs">{detail}</p> : null}
      </div>
    </div>
  );
}

/** The Cortex workspace: explorer, panes, context — inside Buzz's chrome. */
export function CortexScreen() {
  const session = useVaultSession();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { tree, workspace, docs } = session.state;

  const rows = useMemo(() => visibleRows(tree), [tree]);
  const documents = useMemo(
    () =>
      rows
        .filter((row) => row.entry.kind === "document")
        .map((row) => ({
          id: row.entry.id,
          title: row.entry.title,
          context:
            rows.find((other) => other.entry.id === row.parentId && other.entry.kind !== "document")
              ?.entry.title ?? "Cortex",
        })),
    [rows],
  );
  const titles = useMemo(
    () => new Map(rows.map((row) => [row.entry.id, row.entry.title])),
    [rows],
  );

  const commands = useMemo<CortexCommand[]>(
    () => [
      { id: 1, title: "Split pane right", context: "Panes", run: () => session.split("vertical") },
      { id: 2, title: "Split pane down", context: "Panes", run: () => session.split("horizontal") },
      {
        id: 3,
        title: workspace.contextPanelCollapsed ? "Show context panel" : "Hide context panel",
        context: "View",
        run: session.toggleContext,
      },
      { id: 4, title: "Go to document…", context: "View", run: () => setSwitcherOpen(true) },
    ],
    [session.split, session.toggleContext, workspace.contextPanelCollapsed],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if (key === "o") {
        event.preventDefault();
        setSwitcherOpen((open) => !open);
      } else if (key === "p") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (session.status === "loading") return <EmptyState title="Opening the Cortex…" />;
  if (session.status === "error") {
    return <EmptyState title="Could not open the vault" detail={session.message ?? undefined} />;
  }
  if (session.status === "empty") {
    return (
      <EmptyState
        title="Nothing in this Cortex yet"
        detail="Point the Cortex screen at a vault in settings."
      />
    );
  }

  const activePane = workspace.panes[workspace.focusedPaneId];
  const activeDocId = activePane?.activeTab ?? null;

  return (
    <div
      data-testid="cortex-screen"
      className="flex h-full min-h-0 bg-background text-foreground"
    >
      <aside className="flex w-64 shrink-0 flex-col border-border border-e">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="font-medium text-xs">Cortex</span>
          {session.indexing ? (
            <span className="text-2xs text-muted-foreground">Indexing…</span>
          ) : null}
          {!session.watching ? (
            <span className="text-2xs text-destructive">Not live</span>
          ) : null}
        </div>
        <div className="min-h-0 flex-1">
          <Explorer
            tree={tree}
            activeDocId={activeDocId}
            onExpand={session.expand}
            onCollapse={session.collapse}
            onOpen={session.open}
          />
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <PaneArea
          workspace={workspace}
          docs={docs}
          titles={titles}
          onOpen={session.open}
          onFocusTab={session.focusTab}
          onCloseTab={session.closeTab}
        />
      </main>

      {workspace.contextPanelCollapsed ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Show context panel"
          className="self-start"
          onClick={session.toggleContext}
        >
          <PanelRight aria-hidden className="size-4" />
        </Button>
      ) : (
        <aside className="w-64 shrink-0 border-border border-s">
          <ContextPanel docId={activeDocId} onOpen={session.open} />
        </aside>
      )}

      <QuickSwitcher
        open={switcherOpen}
        entries={documents}
        onPick={session.open}
        onClose={() => setSwitcherOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
```

- [ ] **Step 2: Switch the route behind the setting**

Replace `desktop/src/app/routes/brain.tsx` with:

```tsx
import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";

import { getCortexUiEnabled } from "@/features/cortex/lib/cortexSettings";
import { ViewLoadingFallback } from "@/shared/ui/ViewLoadingFallback";

const CortexScreen = React.lazy(async () => {
  const module = await import("@/features/cortex/ui/CortexScreen");
  return { default: module.CortexScreen };
});

const LegacyBrainScreen = React.lazy(async () => {
  const module = await import("@/features/brain/ui/BrainScreen");
  return { default: module.BrainScreen };
});

export const Route = createFileRoute("/brain")({
  component: BrainRouteComponent,
});

function BrainRouteComponent() {
  // Read once per mount: switching implementations is a reload, not live.
  const [useCortex] = React.useState(getCortexUiEnabled);
  const Screen = useCortex ? CortexScreen : LegacyBrainScreen;
  return (
    <React.Suspense fallback={<ViewLoadingFallback kind="brain" />}>
      <Screen />
    </React.Suspense>
  );
}
```

- [ ] **Step 3: Write the performance gate**

Create `desktop/tests/e2e/cortex-perf.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

import { installMockBridge } from "../helpers/e2eBridge";

// The budgets from the spec. A regression here is a failing build, not a
// judgement call.
const BUDGET_MS = {
  treeInteractive: 300,
  openDocument: 120,
  explorerScroll: 16,
};

test.describe("cortex workspace performance", () => {
  test.beforeEach(async ({ page }) => {
    await installMockBridge(page);
  });

  test("the tree is interactive within budget", async ({ page }) => {
    const started = Date.now();
    await page.goto("/brain");
    await expect(page.getByTestId("cortex-screen")).toBeVisible();
    await expect(page.locator("[data-testid^='cortex-row-']").first()).toBeVisible();
    expect(Date.now() - started).toBeLessThan(BUDGET_MS.treeInteractive);
  });

  test("opening a document is within budget", async ({ page }) => {
    await page.goto("/brain");
    const firstDocument = page.locator("[data-testid^='cortex-row-']").last();
    await expect(firstDocument).toBeVisible();

    const started = Date.now();
    await firstDocument.click();
    await expect(page.locator("article")).toBeVisible();
    expect(Date.now() - started).toBeLessThan(BUDGET_MS.openDocument);
  });

  test("the explorer keeps its DOM small while scrolling", async ({ page }) => {
    await page.goto("/brain");
    await expect(page.getByTestId("cortex-screen")).toBeVisible();
    await page.mouse.wheel(0, 2000);
    const rowCount = await page.locator("[data-testid^='cortex-row-']").count();
    expect(rowCount).toBeLessThan(80);
  });
});
```

Register the spec in `desktop/playwright.config.ts` by adding `"e2e/cortex-perf.spec.ts"` to the `smoke` project's `testMatch` list.

The mock bridge must answer the cortex commands. Extend `desktop/tests/helpers/e2eBridge.ts` with handlers for `cortex_open_vault`, `cortex_tree`, `cortex_doc_meta`, `cortex_doc_content`, and `cortex_backlinks`, returning a fixture vault of at least 600 documents across a handful of brains — a small fixture would make the budgets meaningless. Follow the existing handler pattern in that file.

- [ ] **Step 4: Run the gate**

```bash
pnpm --dir desktop test:e2e:smoke
```

Expected: PASS. If a budget fails, fix the implementation — do not raise the budget. Record the actual measured numbers in the spec's performance table, replacing the target with `target / measured`.

- [ ] **Step 5: Run the full local gate**

```bash
just ci
```

Expected: fmt, clippy, biome, file-size, px-text, and unit tests all clean.

- [ ] **Step 6: Commit**

```bash
git add desktop/src/features/cortex desktop/src/app/routes/brain.tsx \
        desktop/tests/e2e/cortex-perf.spec.ts desktop/tests/helpers/e2eBridge.ts \
        desktop/playwright.config.ts docs/superpowers/specs/2026-08-01-cortex-vault-workspace-design.md
git commit -s -m "feat(cortex): mount the Cortex workspace behind a setting with a performance gate"
```

---

## Definition of done

- [ ] All Rust tests pass: `cargo test --manifest-path desktop/src-tauri/Cargo.toml cortex_vault`
- [ ] All frontend tests pass: `pnpm --dir desktop test`
- [ ] The performance gate passes: `pnpm --dir desktop test:e2e:smoke`
- [ ] `just ci` is clean
- [ ] The spec's performance table carries measured numbers, not just targets
- [ ] `features/brain/` is untouched and still reachable by setting `cortex.newUi` to `0`
- [ ] The Cortex folder on disk is byte-identical to before — only `.buzz/` was added

## Not in this plan

Phases 3–6 from the spec: the CodeMirror editor and any writing, the WebGL graph, the search panel, and the relay/Nostr source. Each gets its own spec and plan. Deleting `features/brain/` happens once the new screen has carried real use — it is not part of this plan.

