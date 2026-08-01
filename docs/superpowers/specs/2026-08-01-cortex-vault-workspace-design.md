# Cortex Vault + Workspace — Design

**Date:** 2026-08-01
**Status:** Approved, ready for planning
**Scope:** Phase 1 of the Brain rebuild — the Rust vault core and the workspace shell.

---

## Problem

The Brain screen (`desktop/src/features/brain/`, ~9,100 lines) is unusably slow
against the real Cortex vault (622 markdown files, 3.9 MB). Four causes, each
independently sufficient to cause the lag:

1. **No index, no cache.** `importPersonalCortex` reads every markdown file over
   Tauri IPC and re-projects the entire corpus on every load *and* on every
   filesystem change. One keystroke in one file triggers a full vault reload.
2. **One corpus object in React state.** A new `BigBrainCorpus` reference
   invalidates every downstream `useMemo` — `computeBigBrainLayout`, node and
   edge derivation, scope computation — so a single-file edit recomputes the
   whole graph layout.
3. **The graph is DOM.** `@xyflow/react` renders each node as a real DOM element
   plus SVG edges. At 600+ nodes that is tens of thousands of DOM nodes with no
   virtualization.
4. **Full text of every file lives in memory**, stored twice per file
   (`content` and `body` on `BigBrainFile`).

## Approach

Rebuild from scratch, taking Obsidian's architecture: a persistent metadata
cache with incremental parsing, deferred view rendering, and a virtualized
tree. Unlike Obsidian, the index lives in Rust and SQLite rather than
JavaScript and IndexedDB — the Tauri backend is already there and gives us a
cold start that is a database read rather than 622 IPC round trips.

The new code lives at `desktop/src/features/cortex/` and
`desktop/src-tauri/src/cortex_vault/`. The existing `features/brain/` is left
untouched and a setting switches between them; the old feature is deleted in
one pass once the new one carries the workload.

**The Cortex folder is read-only to this phase.** No moves, no renames, no
writes — not even accidentally via an index bug. Writing arrives in Phase 3.

### Decomposition

The full rebuild is six sub-projects. This spec covers 1 and 2.

| # | Sub-project | Content |
|---|---|---|
| 1 | **Vault core (Rust)** | Watcher, incremental parser, SQLite index, Tauri commands + delta events |
| 2 | **Workspace shell** | Virtualized Cortex explorer, tabs + split panes, backlinks/outline, quick switcher |
| 3 | Editor | CodeMirror 6 live preview, wikilink autocomplete, write-back |
| 4 | Graph | WebGL canvas, d3-force in a worker, global + local graph |
| 5 | Search | FTS5 result panel with context |
| 6 | Shared Cortex | Re-attach the relay/Nostr source |

---

## Architecture

Three layers with a hard boundary. The frontend never receives the whole
corpus again.

```
Rust  (src-tauri/src/cortex_vault/)      truth + computation
  scanner    walk the vault, mtime+size as the cheap change check
  parser     frontmatter, headings, wikilinks, tags (pulldown-cmark)
  index      SQLite at <vault>/.buzz/cortex-index.db
  watcher    notify-debouncer-full -> reparse only changed paths
  api        Tauri commands (queries) + one event channel (deltas)
        |
        |  small, finished answers — never the whole vault
        v
Store (features/cortex/store/)           thin renderer cache
  holds only: visible tree slice, open documents, active query results
        |
        v
UI    (features/cortex/ui/)              Buzz-native Obsidian layout
```

### Three rules that distinguish this from the old implementation

1. **Nothing reloads wholesale.** A watcher event yields
   `{ changed: [...], removed: [...] }`. Rust reparses only those files,
   updates the affected index rows, and emits a delta. The frontend merges the
   delta — no new root object, no cascade of invalidated memos.
2. **Document content loads per file, never ahead of time.** `content` is in
   memory only for documents actually open in a pane. The index knows metadata
   and links, not full text (that lives in SQLite FTS5).
3. **Cold start is a SQLite read.** On start the index is opened, the tree
   returns from a single query, and the rescan continues in the background.

---

## Vault core (Rust)

Module layout under `desktop/src-tauri/src/cortex_vault/`:

| Module | Responsibility | Depends on |
|---|---|---|
| `parser.rs` | markdown bytes -> `ParsedDoc` (pure, no IO) | regex, serde_yaml |
| `schema.rs` | SQLite DDL, schema version, migration-by-rebuild | rusqlite |
| `index.rs` | apply `ParsedDoc` batches to the DB, resolve links, run queries | schema.rs |
| `scanner.rs` | walk vault, diff against `doc.mtime`/`doc.size`, drive `index` | parser, index |
| `watcher.rs` | debounced filesystem events -> changed/removed path sets | notify-debouncer-full |
| `api.rs` | Tauri commands + delta event emission | all of the above |

Each module is testable on its own: `parser.rs` against fixture bytes with no
filesystem, `index.rs` against an in-memory SQLite, `scanner.rs` against a
temp directory.

### Dependencies

**No new dependencies.** Everything needed is already in
`desktop/src-tauri/Cargo.toml`: `rusqlite` (bundled, 0.37),
`notify-debouncer-full` (0.7), `serde_yaml` (0.9), `regex` (1), `tempfile` (3).

Markdown is parsed with a line scanner over `regex` rather than a CommonMark
parser. Obsidian wikilinks and inline tags are not CommonMark anyway, and a
line scanner yields the line numbers that `heading` and `link` need without
extra bookkeeping.

### SQLite schema

The index lives at `<vault>/.buzz/cortex-index.db`. `.buzz/` is added to
`.gitignore` in the Deins repo. The index is disposable: a `schema_version`
row mismatch, a corrupt file, or a manual delete all lead to the same
recovery — drop everything and full rescan.

```sql
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- rows: schema_version, vault_root, last_full_scan

CREATE TABLE folder (
  id          INTEGER PRIMARY KEY,
  parent_id   INTEGER REFERENCES folder(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL UNIQUE,   -- internal only, never shown in the UI
  name        TEXT NOT NULL,
  brain_kind  TEXT NOT NULL,          -- 'brain' | 'sub_brain' | 'plain'
  anchor_doc  INTEGER REFERENCES doc(id) ON DELETE SET NULL,
  title       TEXT NOT NULL           -- resolved display title
);

CREATE TABLE doc (
  id          INTEGER PRIMARY KEY,
  folder_id   INTEGER NOT NULL REFERENCES folder(id) ON DELETE CASCADE,
  rel_path    TEXT NOT NULL UNIQUE,   -- internal only
  slug        TEXT NOT NULL,          -- basename without extension, for link resolution
  title       TEXT NOT NULL,          -- frontmatter.title | first H1 | humanized basename
  mtime_ms    INTEGER NOT NULL,
  size_bytes  INTEGER NOT NULL,
  is_anchor   INTEGER NOT NULL,       -- 1 if this is its folder's anchor document
  parse_error TEXT                    -- non-null means the document indexed with a defect
);
CREATE INDEX doc_folder ON doc(folder_id);
CREATE INDEX doc_slug   ON doc(slug);

CREATE TABLE link (
  from_doc    INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  to_doc      INTEGER REFERENCES doc(id) ON DELETE SET NULL,  -- null = unresolved
  target_raw  TEXT NOT NULL,
  anchor      TEXT,                   -- the #heading part, if any
  alias       TEXT,
  line        INTEGER NOT NULL
);
CREATE INDEX link_from ON link(from_doc);
CREATE INDEX link_to   ON link(to_doc);

CREATE TABLE tag (
  doc_id      INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  tag         TEXT NOT NULL
);
CREATE INDEX tag_doc ON tag(doc_id);
CREATE INDEX tag_name ON tag(tag);

CREATE TABLE heading (
  doc_id      INTEGER NOT NULL REFERENCES doc(id) ON DELETE CASCADE,
  level       INTEGER NOT NULL,
  text        TEXT NOT NULL,
  line        INTEGER NOT NULL
);
CREATE INDEX heading_doc ON heading(doc_id);

CREATE VIRTUAL TABLE doc_fts USING fts5(
  title, body, doc_id UNINDEXED      -- a real table: delete by doc_id, no rowid bookkeeping
);
```

`doc_fts` is built in this phase but not surfaced until Phase 5. Building it
now avoids a second full rescan later.

### Brain semantics

`brain_kind` is derived, not configured:

- A folder is a **brain** if it contains an anchor document — `index.md`, or
  `<folder>.md`, or `<folder>-brain.md` — and its parent chain contains no other
  brain.
- A folder is a **sub-brain** under the same anchor rule when an ancestor is
  already a brain.
- Everything else is **plain**.

A folder's `title` is the anchor document's title when one exists, otherwise
the humanized folder name. The anchor document is marked `is_anchor` and is
**not** listed as a child in the tree — clicking the brain itself opens it.

### Link resolution

Wikilink targets resolve against `doc.slug`, case-insensitively, preferring a
match inside the linking document's own brain before falling back to a
vault-wide unique match. Ambiguous or missing targets store `to_doc = NULL`
and are rendered dimmed rather than broken. Resolution runs inside the index
transaction so `link` is always consistent with `doc`.

On rename or delete, links pointing at the affected document are re-resolved —
this is a query over `link_to`, not a rescan.

### Tauri surface

Queries (commands):

| Command | Returns |
|---|---|
| `cortex_open_vault(path)` | `VaultStatus { doc_count, indexing, schema_rebuilt }` — opens/creates the index and starts the background scan |
| `cortex_tree(folder_id \| null)` | one level of children: folders and documents with title, kind, child counts |
| `cortex_doc_meta(doc_id)` | title, brain path (as titles), headings, tags, parse_error |
| `cortex_doc_content(doc_id)` | raw markdown for one document |
| `cortex_backlinks(doc_id)` | incoming links with source title and line |
| `cortex_resolve_link(from_doc, target_raw)` | `doc_id \| null` |
| `cortex_close_vault()` | stops the watcher, closes the DB |

Events (one channel, `cortex://delta`):

```rust
struct CortexDelta {
  changed_docs:   Vec<DocId>,   // reindexed, metadata may have changed
  removed_docs:   Vec<DocId>,
  changed_folders: Vec<FolderId>,
  indexing:       bool,         // background scan still running
}
```

The delta carries identities, not payloads. The frontend re-queries only what
it currently displays.

### Scanning and watching

Cold start: open the index, serve the tree from SQLite immediately, then walk
the vault in a background task. For each file, compare `mtime_ms` and
`size_bytes` against the stored row — unchanged files are never read. Changed
files are parsed and applied in batches of 64 inside one transaction, each
batch emitting a delta. Documents present in the index but absent from disk
are removed at the end of the walk.

Live: `notify-debouncer-full` with a 200 ms debounce coalesces bursts (an
agent writing several files, a git checkout) into one changed-path set, which
runs through the same batch path. Watcher failure sets a flag surfaced in the
status bar; it does not tear down the vault.

---

## Workspace shell

The Cortex screen stays inside Buzz — same window chrome, same title bar, same
design tokens. Buzz's global sidebar remains; the workspace fills the rest.

```
+- Buzz sidebar -+- Cortex explorer -+---- Panes ------------+- Context -+
|  (existing)    |                   | [Tab] [Tab] [+]       |           |
|                |  * Vision         | +-------------------+ | Backlinks |
|                |  * Products       | |                   | |           |
|                |    - CMNDR        | |   Document        | | Outline   |
|                |    - Agents       | |                   | |           |
|                |  * Sales          | +-------------------+ |           |
+----------------+-------------------+-----------------------+-----------+
```

### Explorer

Shows Cortex structure, not the filesystem. Brains and sub-brains carry
distinct icons; documents are plain rows. **Labels are always titles** —
frontmatter `title`, else first `# heading`, else humanized basename. No raw
paths appear anywhere in the UI, including tooltips and the breadcrumb.

Rendered through the existing `shared/ui/VirtualizedList`. At 622 documents no
more than roughly forty rows exist in the DOM at once. Children of a folder
load lazily on expand via `cortex_tree(folder_id)` — expanding a brain is one
query, not a corpus traversal.

Non-Cortex subtrees (`raw`, `code`, `.git`, `node_modules`, `.obsidian`) are
excluded via ignore patterns in settings, defaulting to the current
`NON_BRAIN_SUBTREES` list. This is configuration, not hard-wired logic.

### Panes

Tabs plus horizontal and vertical splits. Each tab holds a `docId`. **Only the
active pane renders** — inactive tabs retain scroll position and state as
plain data but hold no DOM subtree (Obsidian's deferred views). In this phase
a pane renders the document read-only through Buzz's existing markdown
renderer; Phase 3 swaps in CodeMirror without touching the shell.

### Context panel

Backlinks and outline, each a single index lookup per document — no scanning,
no computation in the frontend. Collapsible, collapse state persisted.

### Navigation

- Quick switcher (`Cmd+O`): fuzzy over titles and brain membership.
- Command palette (`Cmd+P`): registered into Buzz's existing shortcut system.
- Wikilinks in a rendered document are clickable and resolve through the
  index; unresolved links render dimmed and are not clickable.
- Breadcrumb above the document shows *Brain > Sub-brain > Title*.

### State

Three small stores instead of one corpus. A delta touches exactly one.

| Store | Holds | Persisted |
|---|---|---|
| `treeStore` | expanded folder ids, loaded child slices | expansion only |
| `workspaceStore` | panes, tabs, focus, context-panel collapse | yes |
| `docStore` | LRU cache of open document content, hard cap of 32 | no |

---

## Error handling

The vault is a foreign, moving resource. Every failure stays local.

| Case | Behaviour |
|---|---|
| Unreadable file / broken frontmatter | Indexed with `parse_error` set and a badge in the UI; the rest of the vault is unaffected. The parser never panics. |
| Vault path does not exist | Empty state with a path picker, instead of an endless spinner (today's behaviour). |
| Index corrupt or schema outdated | Index discarded, full rescan in the background; the UI serves whatever is already loaded. |
| Watcher dies | Status bar shows "not live", manual reload available. No silent staleness. |
| File changes under an open tab | Delta invalidates the doc cache, the pane reloads. Becomes a conflict prompt in Phase 3. |
| Rescan during use | Runs in a Rust task, writes in batches, never blocks a query. |

---

## Testing

**Rust** (`cargo test --manifest-path desktop/src-tauri/Cargo.toml`):

- Parser against fixtures: frontmatter variants, missing and malformed YAML,
  wikilinks with alias and `#` anchor, nested and inline tags, CRLF, files
  with no heading.
- Index incrementality: changing one file touches exactly one `doc` row;
  `link` stays consistent in both directions after edit, rename, and delete.
- Brain/sub-brain derivation across all three anchor filename forms, including
  nested brains.
- Link resolution: same-brain preference, vault-wide fallback, ambiguity and
  absence both yielding `NULL`.
- Schema rebuild on version mismatch and on a deliberately corrupted file.

**Frontend** (`*.test.mjs`, matching existing convention):

- Delta merge into each of the three stores.
- Title resolution across all fallbacks.
- Tree assembly from index rows, including anchor suppression.
- Pane/tab reducer: open, split, close, focus, restore from persistence.

**Performance gate.** `desktop/tests/e2e/cortex-perf.spec.ts` runs against a
mock vault of 622 documents whose first brain holds 600, so the virtualization
claim is measured rather than asserted.

| Measurement | Gate | Status |
|---|---|---|
| Route entry to interactive tree | < 3 s wall clock | enforced in CI |
| DOM rows with 600 documents expanded | < 80 | enforced in CI |
| DOM rows after scrolling 4000 px | < 80 | enforced in CI |
| Click to painted document | < 1 s wall clock | enforced in CI |
| Breadcrumb contains no path fragment | exact match on the brain title | enforced in CI |

These are wall-clock ceilings measured through Playwright, which includes
navigation and mock-IPC overhead. They catch a regression of the kind this
rebuild exists to prevent — a tree that renders every row, or a document open
that walks the corpus — but they are looser than the per-operation budgets
originally drafted here.

**Still to measure in-app**, with a DevTools recording against the real vault
once the screen has been used: cold start against a warm SQLite index, delta
latency after a single-file change, explorer scroll frame time, and peak JS
heap. Record them in `docs/superpowers/plans/2026-08-01-cortex-baseline.md`
next to the pre-rebuild numbers.

The measured pre-rebuild baseline is in that same file: reading the real vault
took 2.4–4.0 s on a full disk and 24 ms once 27 GB were freed — the finding
that vault I/O was never the bottleneck.

---

## Out of scope for this phase

CodeMirror editor and any writing (Phase 3), the WebGL graph (Phase 4), the
search panel (Phase 5), the relay/Nostr source (Phase 6). This phase is
reading and navigating — but complete and fast.

`features/brain/` and its Tauri commands stay in place and functional behind a
setting for the duration of this phase.
