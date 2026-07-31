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
- `desktop/src/features/brain/port/BigBrainGraph.test.mjs`
- `desktop/src/features/brain/ui/BrainGraphFlow.tsx`
- `desktop/package.json`
- `pnpm-lock.yaml`
