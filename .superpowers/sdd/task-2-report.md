# Task 2 — Native Cortex source and migration adapters

## Status

Implemented and committed:

- `5b33a3b0 feat(brain): add Cortex source adapters`
- DCO sign-off present.
- No product or architecture context was required.

The native import command is intentionally a thin migration boundary rather
than a second knowledge service: it validates and canonicalizes an existing
vault, returns a structured result, and leaves all source files in place.

## Implementation

### Personal Cortex import

- Added the `import_cortex` Tauri command and registered it in the generated
  handler.
- Added `CortexImportResult` with a canonical `sourcePath`, `fileCount`, and the
  unchanged Markdown files.
- Reused the existing filesystem walker, so nested paths, deterministic sorting,
  non-Markdown filtering, and UTF-8 error behavior remain consistent with
  `read_cortex`.
- Added a desktop native wrapper and `importPersonalCortex`, which maps any
  imported vault to the stable `personal-cortex` module.
- The adapter does not parse, normalize, rewrite, or copy Markdown/frontmatter.

### Local and relay source adapters

- Added a source-agnostic `CortexSource` contract with stable module identity,
  snapshot loading, and live subscription.
- Added the local adapter:
  - imports the configured vault as the private personal module;
  - owns the native filesystem watch boundary;
  - reloads only the personal module after a filesystem event.
- Added the relay adapter:
  - wraps the current `read_relay_brain` records as the stable shared
    `relay-cortex` module;
  - owns the current long-form relay subscription boundary;
  - reloads only the relay module after a relay event.
- Live reload errors can be surfaced through the optional adapter error callback
  without changing existing best-effort relay behavior.

### Production loading path

- Updated `loadBrainGraph(path)` to load the local and relay modules through the
  new adapters and compose them with the Task 1 `composeCortex` seam.
- Preserved local-first duplicate resolution by composing local before relay.
- Preserved offline behavior by treating relay load failure as local-only.
- The already-composed corpus overload remains unchanged.

### Tauri registration

- Added `import_cortex` to the Tauri handler in `desktop/src-tauri/src/lib.rs`.
- `desktop/src-tauri/src/commands/mod.rs` already re-exports every public Cortex
  command through `pub use cortex::*`, so no additional module registration line
  was required.

## Files

Created:

- `desktop/src/features/brain/lib/cortexImport.ts`
- `desktop/src/features/brain/lib/cortexSources.ts`
- `desktop/src/features/brain/lib/cortexSources.test.mjs`

Modified:

- `desktop/src/features/brain/lib/readCortex.ts`
- `desktop/src/features/brain/lib/buildBrainGraph.ts`
- `desktop/src-tauri/src/commands/cortex.rs`
- `desktop/src-tauri/src/commands/cortex_tests.rs`
- `desktop/src-tauri/src/lib.rs`

## TDD evidence

### Baseline

Before changes:

- Desktop Node suite: 3,796 passed, 0 failed.
- Existing Cortex Rust command tests: 9 passed, 0 failed.

### RED

Desktop test written first:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/lib/cortexSources.test.mjs
```

Expected failure:

- `ERR_MODULE_NOT_FOUND` for the not-yet-created `cortexImport.ts`.

Rust tests written first:

```sh
cargo test --manifest-path desktop/src-tauri/Cargo.toml \
  commands::cortex::tests --lib
```

Expected failure:

- `E0425` because `import_cortex_vault` did not exist.

These failures established that both test layers exercised missing production
behavior.

### GREEN

The focused source test passed all three new cases:

- stable personal module import with exact CRLF/frontmatter/trailing whitespace;
- relay record wrapping without content changes;
- a local or relay event reloads only the affected module.

The Cortex Rust test target passed all twelve cases, including:

- byte-for-byte Markdown/frontmatter preservation;
- canonical source path and accurate file count;
- rejection of empty paths and regular files.

The final focused desktop regression command passed 18 tests:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/lib/cortexSources.test.mjs \
  src/features/brain/lib/cortexComposition.test.mjs \
  src/features/brain/lib/mergeCortexFiles.test.mjs \
  src/features/brain/engine/cortexToFacetNodes.test.mjs \
  src/features/brain/engine/pipeline.test.mjs
```

Result: 18 passed, 0 failed.

## Quality gates

- `pnpm typecheck`: passed.
- `pnpm check`: passed.
  - Biome reported only pre-existing warnings/infos in unrelated agent tests and
    the vendored facet-graph engine.
  - File-size, rem-only text, and pubkey truncation checks passed.
- Focused Biome check on all changed desktop files: passed with no fixes.
- `cargo fmt --manifest-path desktop/src-tauri/Cargo.toml -- --check`: passed.
- `cargo clippy --manifest-path desktop/src-tauri/Cargo.toml --lib -- -D warnings`:
  passed.
- Final Cortex Rust command tests: 12 passed, 0 failed.
- Repository pre-commit formatting/file-size hooks: passed.
- Commit-message DCO hook: passed.

## Self-review

- Architecture remains Cortex-canonical: no database, HTTP endpoint, Supabase,
  or parallel knowledge service was added.
- The import result describes an in-place vault; it does not mutate or duplicate
  the vault.
- Stable module IDs do not depend on path spelling or relay event order.
- Source content and paths pass through unchanged at the TypeScript adapter
  boundary; the Rust test compares original and imported content bytes.
- Filesystem and relay live reload closures call only their own source loader.
- The graph loader preserves local-first composition and best-effort relay
  fallback.
- The Tauri command has path validation, structured camel-case serialization,
  public documentation, and explicit handler registration.
- No `unsafe` code or new production `unwrap()`/`expect()` was introduced.
- New `expect()` calls exist only in Rust tests.
- New files are well below the repository file-size cap.
- Full Big Brain UI parity, scoped relay kinds, and agent assignment work remain
  outside this commit.

## Concerns

No blocking concerns.

The imported content remains subject to the pre-existing `CortexFile` contract:
the Rust walker uses `read_to_string`, so a non-UTF-8 `.md` file returns a
structured read error rather than being lossily rewritten. This behavior was not
changed by Task 2.

## Acceptance review fix — production live reload

Review found that the initial implementation correctly isolated reloads inside
each adapter, but `BrainScreen` still subscribed directly to the raw filesystem
and relay events. Its callback invoked the two-source graph loader, so either
event reloaded both modules.

Fixed and committed:

- `19aa00ae fix(brain): preserve modules on source reload`
- DCO sign-off present.

### Correction

- Added a persistent `CortexRuntime` that stores the latest module snapshot by
  source ID and emits snapshots in stable source order.
- A source event replaces only that source's snapshot; all other module
  snapshots remain untouched.
- Kept relay loading and subscription optional so relay failures retain the
  local-only Brain behavior.
- Added `createBrainCortexRuntime` as the production local-plus-relay runtime.
- Updated `loadBrainGraph(path)` to use the same runtime loading semantics.
- Updated `BrainScreen` to:
  - load and subscribe only through the runtime and `CortexSource` contract;
  - build its graph from current module snapshots;
  - remove direct filesystem-watch and relay-subscription imports;
  - tear down prior subscriptions when the vault changes or reloads;
  - keep the editor bound to the active watched vault path.

### Review-fix TDD evidence

RED:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/lib/cortexSources.test.mjs
```

Failed because `cortexSources.ts` did not export the requested
`createCortexRuntime`, proving the persistent runtime path was absent.

GREEN:

- The runtime test loads both modules initially.
- A local event advances only the local load count and publishes
  `local-2 + relay-1`.
- A relay event advances only the relay load count and publishes
  `local-2 + relay-2`.

Final covering command:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/lib/cortexSources.test.mjs \
  src/features/brain/lib/cortexComposition.test.mjs \
  src/features/brain/lib/mergeCortexFiles.test.mjs \
  src/features/brain/engine/cortexToFacetNodes.test.mjs \
  src/features/brain/engine/pipeline.test.mjs
```

Result: 18 passed, 0 failed.

Additional gates:

- `pnpm typecheck`: passed.
- `pnpm check`: passed; only the previously documented unrelated
  warnings/infos were reported.
- Focused Biome check on the four review-fix files: passed with no fixes.
- Repository pre-commit formatting and file-size hooks: passed.
- Commit-message DCO hook: passed.
- Rust was not modified by the review fix, so the prior 12/12 focused Rust
  result remains applicable.

No remaining acceptance concerns were found in the corrected live-reload path.
