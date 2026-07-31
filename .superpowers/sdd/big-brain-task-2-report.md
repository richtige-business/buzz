# Big Brain exact port — Task 2 report

## Outcome

Implemented the source-faithful 2D Big Brain graph on `BigBrainCorpus`:

- bounded, WeakMap-cached D3 force layout with the Big Brain fixed at `(0, 0)`;
- organic hierarchical Sub-Brain clustering without the legacy Buzz facet hubs or concentric-ring engine;
- document neurons with the original eight dendrite directions;
- curved quadratic synapse edges and an animated signal on focused relations;
- original focus precedence for node hover, sidebar scope and preview;
- unrelated node/edge dimming, selected/preview/search states;
- graph search, preview panel, document preview/open callbacks;
- Buzz semantic theme variables only.

`BrainGraphFlow.tsx` exposes the new graph as `BigBrainGraphFlow`; the old route implementation remains untouched for the later route-replacement task.

## TDD evidence

RED was observed before production modules existed:

```text
ERR_MODULE_NOT_FOUND: BigBrainGraph.tsx
tests 1, pass 0, fail 1
```

The anti-ring acceptance test was also observed failing against the initial explicit ring seed before the organic hierarchy replaced it.

GREEN:

```text
node --import ./test-loader.mjs --experimental-strip-types --test \
  src/features/brain/port/BigBrainGraph.test.mjs \
  src/features/brain/port/bigBrainProjection.test.mjs

tests 9, pass 9, fail 0
```

## Verification

- `pnpm typecheck` — PASS
- focused Biome check for all Task 2 files — PASS
- `pnpm check` — PASS (existing unrelated warnings/information remain)
- `pnpm build` — PASS

## Files

- `desktop/src/features/brain/port/bigBrainLayout.ts`
- `desktop/src/features/brain/port/BigBrainGraph.tsx`
- `desktop/src/features/brain/port/bigBrainPreview.tsx`
- `desktop/src/features/brain/port/BigBrainGraph.test.mjs`
- `desktop/src/features/brain/ui/BrainGraphFlow.tsx`
- `desktop/package.json`
- `pnpm-lock.yaml`

## Acceptance review corrections

The initial Task 2 implementation was not source-faithful in several visible
behaviors. This follow-up corrects every graph review finding against
`src/bigbrain/BigBrainApp.tsx` and `src/bigbrain/lib/layout.ts`:

- replaced the invented vertical/organic hierarchy and its anti-ring test with
  the original recursive radial hierarchy, including the 620-unit first ring,
  0.55 nested radius, pinned Big Brain/Cortex semantics, original link/cluster
  strengths, bounded tick counts, and collision pass;
- restored always-visible graph labels;
- restored search-aware edge highlighting and unrelated-edge dimming;
- restored GraphPreviewPanel behavior: filtered frontmatter properties,
  Markdown with GFM, safe external links, and clickable `[[wiki-links]]` using
  the original path/skill-folder/basename resolution order;
- restored BrainMapPanel and SubBrainPanel equivalents for Big Brain and
  Sub-Brain node clicks;
- mapped graph hover callbacks back to real projection scope IDs so graph and
  sidebar share the same hover state.

### Follow-up TDD evidence

RED was observed after adding the parity tests and before adding production
exports:

```text
SyntaxError: BigBrainGraph.tsx does not provide an export named
'buildBigBrainPreview'
tests 1, pass 0, fail 1
```

GREEN focused graph/projection result:

```text
tests 13, pass 13, fail 0
```

Fresh verification after the corrections:

- focused Biome check for the four changed graph files: passed;
- `pnpm typecheck`: passed;
- `pnpm check`: passed (only existing unrelated warnings/information remain);
- `pnpm build`: passed.

### Commit-scope audit

`0a3021a8` contains only the Task 2 graph implementation, its report, required
desktop dependencies, and lockfile changes. No Deins migration tooling or
migration documentation was included in that commit. Existing untracked SDD
briefs/reports in the shared worktree were left untouched and excluded from
this follow-up.
