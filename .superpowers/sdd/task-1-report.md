# Task 1 — Cortex composition foundation

## Implementation summary

Implemented a source-agnostic Cortex composition seam and connected the existing
Brain pipeline to it without changing the legacy local-plus-relay caller.

- Added the `CortexModuleId` and `CortexModule` domain types.
- Added `composeCortex`, which includes mounted modules and their descendants,
  preserves document paths, and keeps the first document for duplicate paths in
  input order.
- Refactored the legacy local/relay merge into an adapter over `composeCortex`,
  retaining local-first duplicate resolution.
- Added a pure `buildBrainGraph` helper and let `loadBrainGraph` accept either a
  composed corpus or the existing vault path. Existing callers continue to use
  the vault-path form; composed callers avoid source loading entirely.
- Added Node test-runner coverage for nested document IDs, deterministic duplicate
  document handling, unmounted graph exclusion, and graph derivation from a
  composed corpus.

Commit: `1018163e feat(brain): add Cortex composition foundation`

## Files changed

- `desktop/src/features/brain/lib/cortexModule.ts` (new)
- `desktop/src/features/brain/lib/cortexComposition.ts` (new)
- `desktop/src/features/brain/lib/cortexComposition.test.mjs` (new)
- `desktop/src/features/brain/lib/buildBrainGraph.ts`
- `desktop/src/features/brain/lib/mergeCortexFiles.ts`

## RED / GREEN TDD evidence

### RED

After writing the focused composition test first, ran:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test src/features/brain/lib/cortexComposition.test.mjs
```

Result: failed with `ERR_MODULE_NOT_FOUND` for `cortexComposition.ts`, proving the
test was exercising the missing production seam rather than existing behavior.

### GREEN

After the minimal implementation, the same focused test passed all four cases.
The final focused regression command passed all 15 tests across composition,
extraction, pipeline, and legacy merge coverage:

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/lib/cortexComposition.test.mjs \
  src/features/brain/engine/cortexToFacetNodes.test.mjs \
  src/features/brain/engine/pipeline.test.mjs \
  src/features/brain/lib/mergeCortexFiles.test.mjs
```

## Verification commands and results

```sh
pnpm typecheck
```

Passed (`tsc --noEmit`, exit 0).

```sh
pnpm check
```

Passed (Biome, file-size, rem-only-text, and pubkey-truncation checks, exit 0).
Biome printed existing non-failing warnings in unrelated agent and facet-graph
engine files; no new warnings or errors were introduced by this change.

The signed commit also ran the repository pre-commit checks successfully.

## Self-review

- Composition contains no relay loading, UI state, or source-specific resolution;
  it consumes only module metadata and `CortexFile`s.
- Descendant inclusion is cycle-safe because modules are activated once and the
  fixed-point loop terminates when no new module becomes active.
- Duplicate module and document behavior is deterministic: first input occurrence
  wins. The legacy adapter preserves its established local-before-relay priority.
- The graph pipeline still supports the existing path-based local-plus-relay flow;
  the composed-corpus path is covered directly by a focused test.
- Public exported types and functions have documentation, imports follow local
  conventions, and the new files pass Biome formatting and file-size checks.

## Concerns

No blocking concerns. Repository-wide `pnpm check` warnings pre-date this task
and are outside its requested scope.

## Independent review

A read-only review of the committed diff found no correctness, compatibility, or
requirements gaps.
