# Big Brain Exact Port — Task 5 Report

## Scope

Implemented only Task 5 from `docs/superpowers/plans/2026-07-31-big-brain-exact-port.md`:

- Source-faithful Big Brain document read/edit surface.
- Typed frontmatter properties with add/remove/rename/type/value editing.
- Markdown/GFM rendering and clickable `[[wiki-links]]`.
- Graph-return and graph-preview-before-editor navigation contract.
- Save through Buzz's existing path-safe Tauri Cortex API.
- Watcher-driven durable refresh (no parallel in-memory write pipeline).
- Compatibility exports/adapters for the old document and node-editor surfaces until Task 6 removes the legacy route.

Shell/sidebar, 2D graph, 3D graph and route replacement were not implemented in this task.

## Source parity references

- `/Users/lucrobuste/agent-workspace/src/bigbrain/components/PropertiesBlock.tsx`
- `/Users/lucrobuste/agent-workspace/src/bigbrain/BigBrainApp.tsx` (`GraphPreviewPanel`, document header/modes, save and editor flow)
- `/Users/lucrobuste/agent-workspace/src/bigbrain/lib/wiki.ts` (`parseFrontmatter`, `serializeFrontmatter`, value conversion)
- `desktop/src-tauri/src/commands/cortex.rs` (`read_cortex_file`, `write_cortex`, `watch_cortex`)
- `desktop/src/features/brain/lib/cortexSources.ts` (watch-event reload and projected runtime publication)

## TDD evidence

RED:

```text
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/port/bigBrainDocument.test.mjs

ERR_MODULE_NOT_FOUND: BigBrainDocument.tsx
```

The compatibility export and projected `NodeEditorPanel` path were also individually observed failing before their implementations.

GREEN:

```text
Focused Task 5 + compatibility tests: 8 passed, 0 failed
All Brain tests: 70 passed, 0 failed
```

Covered contracts:

- Frontmatter property changes retain body text and both aliased/section wiki links.
- Typed number/list/tag/checkbox values survive parse/serialize.
- Opening an editor from a graph preview records preview state before editor navigation.
- The projected document renders read/edit, properties, graph return and wiki-link preview surfaces.
- Buzz writes the exact projected vault-relative path.
- Relay-backed files remain read-only.

## Verification

```text
pnpm typecheck
PASS (tsc --noEmit)

pnpm exec biome check <Task 5 files>
PASS (6 files, no fixes required)

pnpm build
PASS (tsc && vite build)

pnpm check
PASS. Biome, file-size, px-text and pubkey-truncation gates exit 0.
The command reports existing informational/style warnings outside Task 5.
```

## Files

- `desktop/src/features/brain/port/BigBrainDocument.tsx`
- `desktop/src/features/brain/port/bigBrainDocument.test.mjs`
- `desktop/src/features/brain/lib/editCortex.ts`
- `desktop/src/features/brain/ui/BrainDocumentPanel.tsx`
- `desktop/src/features/brain/ui/BrainDocumentPanel.test.mjs`
- `desktop/src/features/brain/ui/NodeEditorPanel.tsx`

## Live update contract

`saveBigBrainFile` writes `BigBrainFile.path` through `write_cortex`. The Rust command validates the relative path and writes the source file. The already-running recursive Cortex watcher emits `cortex-changed`; `createLocalCortexSource` reloads the local modules; `projectCortexRuntime` publishes a new `BigBrainCorpus`. The document component accepts that durable corpus snapshot and does not create a second knowledge state.

## Concern

No Task 5 blocker remains. Repository-wide check output still contains existing warnings and informational suggestions outside this task, but the gate exits 0.
