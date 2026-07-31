# Big Brain exact port — Task 1 report

## Status

DONE — implemented the Cortex-to-Big-Brain projection and its live runtime
adapter. No UI, legacy graph, source-vault, or unrelated working-tree files were
changed.

## Canonical source review

The implementation was derived from the current exact-port plan and the original
Big Brain behavior in:

- `/Users/lucrobuste/agent-workspace/src/bigbrain/lib/wiki.ts`
  - `WikiFile` / `WikiFolder` / graph / scope shapes
  - `buildLinkIndex`, suffix/basename wiki-link resolution
  - `buildGraph`, anchor-meta folding, unresolved targets, brain-map edges
  - `index.md` and name-matching `*-brain.md` folder promotion
- `/Users/lucrobuste/agent-workspace/src/bigbrain/BigBrainApp.tsx`
  - recursive sidebar folder membership
  - folder/vault hover-scope membership
- `/Users/lucrobuste/Desktop/big-brain/cortex/AGENTS.md`
  - current Cortex structure and recursive Sub-Brain convention

## Implementation

Created `desktop/src/features/brain/port/bigBrainProjection.ts`:

- `projectCortexModules(modules): BigBrainCorpus`
- stable original-style IDs:
  - `file:<root-module-id>:<canonical-path>`
  - `folder:<root-module-id>:<canonical-path>`
  - `brain:vault:<root-module-id>`
  - `subbrain:<canonical-folder-path>`
- a deduplicated recursive folder tree with direct files, child folders, owning
  modules, anchor identity, and Sub-Brain promotion
- unchanged source content plus parsed frontmatter, body, and wiki-link metadata
- original link-index behavior: full path, path suffixes, basename, same-vault
  preference, relative-link cleanup, aliases and heading suffixes
- graph nodes and edges without the facet pipeline:
  - Big Brain and vault hubs
  - recursive Sub-Brain hubs
  - visible knowledge documents
  - resolved/unresolved wiki edges
  - recursive brain-map and brain-anchor edges
- vault, module, folder and file scope membership; folder scopes include every
  visible document in the entire contained subtree
- original exclusions for raw/code/docs/dependency/archive subtrees and folding
  of anchor/index/log/AGENT_START documents into their Brain hub

Modified `desktop/src/features/brain/lib/cortexSources.ts`:

- `projectCortexRuntime(runtime)` projects initial and every subsequent live
  `CortexModule[]` snapshot
- `createBigBrainCortexRuntime(path)` exposes the production local-plus-relay
  live corpus runtime
- source-specific snapshot retention and watcher behavior remain owned by the
  existing `CortexRuntime`

## TDD evidence

### RED

Created
`desktop/src/features/brain/port/bigBrainProjection.test.mjs` before production
code and ran:

```sh
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/port/bigBrainProjection.test.mjs
```

Actual failure:

```text
Error [ERR_MODULE_NOT_FOUND]: Cannot find module
'.../src/features/brain/port/bigBrainProjection.ts'
...
not ok 1 - src/features/brain/port/bigBrainProjection.test.mjs
# fail 1
```

This proved the test exercised the missing projection. The focused acceptance
case covers both anchor conventions, resolved wiki edges, and complete recursive
folder membership. A second case covers initial and live runtime projection.

### GREEN

```sh
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/port/bigBrainProjection.test.mjs \
  src/features/brain/lib/cortexSources.test.mjs \
  src/features/brain/lib/cortexComposition.test.mjs
```

Result: 9 passed, 0 failed.

## Verification

```sh
pnpm typecheck
```

Passed after correcting one internal mutable-folder/public readonly-folder
signature detected by the first typecheck.

```sh
pnpm check
```

Passed, including Biome, file-size, rem-only text and pubkey truncation gates.
Biome reports only pre-existing warnings/information in the agents tests and
legacy facet engine; the new Task 1 files are formatted and add no warning.

```sh
pnpm build
```

Passed: TypeScript compile plus Vite production build (4,732 modules
transformed). Vite printed the existing chunk-size and mixed-import warnings.

```sh
git diff --check
```

Passed.

## Self-review

- Task scope is isolated to the two planned projection files, the live source
  adapter, and this report.
- File/folder identity uses a module's top-most ancestor, so promotion and
  independent child-module reloads cannot churn document IDs.
- Duplicate paths are deterministic (first module snapshot wins), matching the
  existing local-first runtime order.
- Empty, cyclic or missing module-parent links terminate safely at a stable
  module root.
- Wiki links never use the facet pipeline and map anchor/meta targets to their
  owning Brain hub as the original graph does.
- Scope membership is computed from visible projected document nodes, not
  checkboxes or the legacy radial/facet graph.
- No new production non-null assertions, unsafe code, external writes, or
  source-content mutation were introduced.

## Concerns

No blocking concerns for Task 1. The route and visible UI still consume the
legacy implementation until later exact-port tasks connect this corpus; that is
explicitly outside Task 1.

## Review remediation

The follow-up review identified two projection correctness gaps. Both were
reproduced with focused tests before the production code changed and are fixed
in this follow-up.

- Sub-Brain node IDs and `brain://` paths now include the owning vault ID.
  Identical folder paths in independent vaults therefore retain separate hub
  nodes, parent-map edges, document ownership edges, and wiki-link targets.
- Root-level `index.md`, `log.md`, `AGENT_START.md`, `BRAIN_PROTOCOL.md`, and
  legacy `*-protocol.md` files now follow the original `wiki.ts` metadata
  folding rule. They are excluded from visible document nodes and wiki links
  resolve to their owning vault hub.

### Regression coverage

`bigBrainProjection.test.mjs` now proves:

- two vaults with the same `cortex/team-brain` path produce separate Sub-Brain
  IDs and distinct parent and wiki-link edges;
- root metadata documents do not become standalone graph nodes and their links
  point at `brain:vault:<vault-id>`.

### Verification after remediation

```sh
cd desktop
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/port/bigBrainProjection.test.mjs \
  src/features/brain/lib/cortexSources.test.mjs
```

Passed: 7 tests, 0 failures.

```sh
pnpm typecheck && pnpm check && pnpm build
```

Passed. `pnpm check` emitted only the repository's pre-existing warnings in
the legacy facet engine and agent test files; the production build completed.
