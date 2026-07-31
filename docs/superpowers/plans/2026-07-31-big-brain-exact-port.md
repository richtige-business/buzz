# Big Brain Exact Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Buzz's simplified Cortex screen with a source-faithful Big Brain application backed by the current `Desktop/big-brain` corpus.

**Architecture:** A projection adapter maps live Cortex module snapshots into the original Big Brain file/folder/link/scope model. Ported components consume that model, while Buzz owns local file access, live updates, writes, and theme tokens. The existing faceted/radial graph is removed from the Brain route.

**Tech Stack:** React, TypeScript, React Flow, D3 force, Three.js, Tauri source APIs, Tailwind semantic theme tokens, Node test runner.

## Global Constraints

- UI structure and interactions must match `/Users/lucrobuste/agent-workspace/src/bigbrain`.
- Corpus and anatomical asset source: `/Users/lucrobuste/Desktop/big-brain`.
- Use Buzz theme tokens; never import the old fixed-colour stylesheet.
- The path header, checkbox tree, faceted graph, radial layout, substitute nodes and fake controls must not remain reachable from `/brain`.
- Relay collaboration controls stay absent until a real Buzz Relay adapter exists.
- Every task starts with a failing focused test and ends with focused tests, typecheck, check, build and a DCO-signed commit.

---

### Task 1: Cortex-to-Big-Brain projection

**Files:**
- Create: `desktop/src/features/brain/port/bigBrainProjection.ts`
- Create: `desktop/src/features/brain/port/bigBrainProjection.test.mjs`
- Modify: `desktop/src/features/brain/lib/cortexSources.ts`

**Interfaces:**
- Consumes `readonly CortexModule[]`.
- Produces `BigBrainCorpus` with stable files, folders, wiki-link graph edges and scope membership.

- [ ] Write a failing test proving matching `index.md` / `*-brain.md` folders become promoted Sub-Brains, wiki links become edges, and a folder scope returns every contained node.
- [ ] Run: `cd desktop && node --import ./test-loader.mjs --experimental-strip-types --test src/features/brain/port/bigBrainProjection.test.mjs`. Expect FAIL because `projectCortexModules` does not exist.
- [ ] Implement `projectCortexModules(modules): BigBrainCorpus`: build the tree from paths, preserve canonical document IDs, parse frontmatter/wiki links, and derive original graph/scope metadata without the facet pipeline.
- [ ] Re-run the focused projection and source tests; run `pnpm typecheck`.
- [ ] Commit: `feat(brain): project Cortex into Big Brain model`.

### Task 2: Port original 2D graph

**Files:**
- Create: `desktop/src/features/brain/port/bigBrainLayout.ts`
- Create: `desktop/src/features/brain/port/BigBrainGraph.tsx`
- Create: `desktop/src/features/brain/port/BigBrainGraph.test.mjs`
- Modify: `desktop/src/features/brain/ui/BrainGraphFlow.tsx`

**Interfaces:**
- Consumes `BigBrainCorpus`, selected document and hover scope.
- Emits document select, preview, and hover-scope callbacks.

- [ ] Write failing tests: Big Brain is fixed at origin; nested Sub-Brains cluster by original force layout; scope highlight dims unrelated nodes.
- [ ] Run the focused test; expect FAIL against the current concentric-ring implementation.
- [ ] Port `computeLayout`, `WikiNodeView`, `WikiEdgeView`, graph search, preview and highlight state from the original source. Keep D3 bounded/cached for responsiveness.
- [ ] Use semantic theme variables only for colour/surfaces while retaining neuronal nodes, dendrites, labels and curved synapse edges.
- [ ] Run focused test, typecheck, check and production build.
- [ ] Commit: `feat(brain): port Big Brain graph`.

### Task 3: Port the newer anatomical 3D Brain

**Files:**
- Create: `desktop/src/features/brain/port/BigBrainView3D.tsx`
- Create: `desktop/src/features/brain/port/BigBrainView3D.test.mjs`
- Create: `desktop/public/big-brain-model.json`
- Modify: `desktop/src/features/brain/ui/BrainGraph3D.tsx`

**Interfaces:**
- Consumes projected graph nodes/edges and `focusedIds`.
- Emits shared hover and selected-document events.

- [ ] Write a failing scene test proving the model URL is the converted newer `Free_Brain.obj` asset and `focusedIds` drives visual node state.
- [ ] Run the test; expect FAIL.
- [ ] Convert the newer OBJ into the browser geometry payload; port original glass shell, interior neuron/dendrite geometry, fibres, picking, tooltip, click and scope painting.
- [ ] Run renderer tests, typecheck and production build.
- [ ] Commit: `feat(brain): port Big Brain 3D view`.

### Task 4: Port Big Brain shell and sidebar

**Files:**
- Create: `desktop/src/features/brain/port/BigBrainShell.tsx`
- Create: `desktop/src/features/brain/port/BigBrainSidebar.tsx`
- Create: `desktop/src/features/brain/port/BigBrainSidebar.test.mjs`
- Modify: `desktop/src/features/brain/ui/BrainScreen.tsx`
- Modify: `desktop/src/features/brain/ui/BrainNavigation.tsx`

**Interfaces:**
- One state owner for editor/graph/brain view, selected document, preview and hover scope.
- Source settings are separate from visible page identity.

- [ ] Write failing tests: Cortex/Sub-Brains are expandable dropdowns with files; no checkbox tree is rendered; the page title never contains a filesystem path.
- [ ] Run focused test; expect FAIL.
- [ ] Port the original header, search, editor/graph/brain switcher, promoted Sub-Brain tree, folder/file expansion and hover handlers. Place source path and reload only inside a settings popover.
- [ ] Verify focused tests, typecheck, check and build.
- [ ] Commit: `feat(brain): port Big Brain shell and sidebar`.

### Task 5: Port document, properties, editor and live writes

**Files:**
- Create: `desktop/src/features/brain/port/BigBrainDocument.tsx`
- Create: `desktop/src/features/brain/port/bigBrainDocument.test.mjs`
- Modify: `desktop/src/features/brain/ui/BrainDocumentPanel.tsx`
- Modify: `desktop/src/features/brain/ui/NodeEditorPanel.tsx`
- Modify: `desktop/src/features/brain/lib/editCortex.ts`

- [ ] Write failing tests proving frontmatter property edits retain wiki links and graph preview opens before editor navigation.
- [ ] Run focused test; expect FAIL.
- [ ] Port original properties, Markdown/wiki-link preview, read/edit toggle, save, graph return and watcher-driven refresh paths through Buzz file APIs.
- [ ] Verify focused tests, typecheck, check and build.
- [ ] Commit: `feat(brain): port Big Brain document flows`.

### Task 6: Replace legacy route and verify parity

**Files:**
- Modify: `desktop/src/features/brain/ui/BrainScreen.tsx`
- Modify: `desktop/src/features/brain/lib/buildBrainGraph.ts`
- Modify: `desktop/src/features/brain/engine/layout.ts`
- Create: `desktop/src/features/brain/port/bigBrainParity.test.mjs`
- Create: `docs/superpowers/reports/2026-07-31-big-brain-parity.md`

- [ ] Write a failing route test proving `BrainScreen` mounts `BigBrainShell` and not the faceted/radial renderer.
- [ ] Run focused test; expect FAIL.
- [ ] Make `BigBrainShell` the only `/brain` implementation; remove unreachable legacy brain UI and graph pipeline only after dependency checks.
- [ ] Run all Brain tests, typecheck, check and build.
- [ ] Perform side-by-side visual inspection against the original in light and dark Buzz themes for sidebar, editor, graph, 3D, scope hover, node selection, save and live vault updates. Record any mismatch as a defect.
- [ ] Commit: `feat(brain): replace Cortex screen with Big Brain port`.

