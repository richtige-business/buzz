# Big Brain exact port — Task 3 report

## Outcome

Ported the original anatomical Big Brain renderer into
`desktop/src/features/brain/port/BigBrainView3D.tsx` without the legacy facet
graph projection. The component consumes `BigBrainCorpus`, the same
`focusedIds` set used by the 2D graph/sidebar, and emits node hover plus real
document selection events.

Source behaviour retained from
`/Users/lucrobuste/agent-workspace/src/bigbrain/components/BrainView.tsx`:

- physical front/back glass shell with the original material parameters;
- instanced neuron somas with eight dendrite cones;
- deterministic interior placement and cell orientation;
- soft glow halos and curved, per-segment synapse fibres;
- hover precedence over sidebar scope, including directly connected nodes;
- screen-space picking, tooltip, click-versus-drag guard, OrbitControls, zoom,
  damping and resize handling;
- Buzz semantic surface/text tokens around the WebGL scene.

The browser geometry payload is now `desktop/public/big-brain-model.json` and
records the newer asset source:

- source: `/Users/lucrobuste/Desktop/big-brain/assets/3d/Free_Brain.obj`
- SHA-256: `b320fca9c990bf914e441ac0604b837258cec5b7a2ec1698b93dffe61aa16503`
- 5,559 vertices, 11,200 triangles, 550 baked interior points

Added `@types/three@0.184.1` so Three.js and its example modules are checked by
the desktop TypeScript build. The legacy `BrainGraph3D` exports the new exact
component for compatibility until the final route replacement removes the old
renderer.

## TDD evidence

`BigBrainView3D.test.mjs` was created before the production component. Its first
run failed with `ERR_MODULE_NOT_FOUND` for `BigBrainView3D.tsx`. After the port,
it verifies the model URL/source identity, direct `BigBrainCorpus` projection,
`focusedIds` scope paint and hover-neighbour precedence.

## Verification

Run from `desktop/`:

- Focused 3D tests (new exact port plus legacy compatibility): 9 passed, 0
  failed.
- `pnpm typecheck`: passed through the production build's `tsc` phase.
- `pnpm check`: passed; only pre-existing informational/warning diagnostics in
  agent and legacy facet-engine files were printed.
- `pnpm build`: passed; Vite transformed 4,749 modules and produced the desktop
  bundle.
- New renderer size: 782 lines, below the 1,000-line cap.

## Scope discipline

No shell/sidebar, 2D graph, route, document-flow, migration, or Cortex-path
files were modified by Task 3.
