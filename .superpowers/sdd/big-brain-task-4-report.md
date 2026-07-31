# Big Brain Task 4 Report — Shell and Sidebar

## Outcome

Buzz's `/brain` screen now mounts a single Big Brain shell instead of the
temporary Cortex header, checkbox composition tree, and legacy graph switcher.
The shell owns editor/graph/brain view state, document selection, document
preview, persistent scope selection, transient hover scope, global search, and
source settings.

## Source fidelity

The implementation was compared directly with the newer Big Brain source in
`src/bigbrain/BigBrainApp.tsx`, especially:

- `FolderNode`: recursive folders/files, independent expansion, anchor files,
  and hover propagation.
- `HeaderSearch`: global document/brain search and result selection.
- `WikiSidebar`: Big Brain dropdown, Cortex entry, promoted top-level
  Sub-Brains, nested folder/file navigation, and hover scopes.
- `BigBrainApp` header/render switch: Editor, Graph, and Brain modes with one
  shared selection/preview state.

Buzz semantic theme tokens replace the original app's fixed colors. The local
source path is absent from the visible page identity and is available only in
the source-settings popover.

## Files

- `desktop/src/features/brain/port/BigBrainShell.tsx`
- `desktop/src/features/brain/port/BigBrainSidebar.tsx`
- `desktop/src/features/brain/port/BigBrainSidebar.test.mjs`
- `desktop/src/features/brain/ui/BrainNavigation.tsx`
- `desktop/src/features/brain/ui/BrainNavigation.test.mjs`
- `desktop/src/features/brain/ui/BrainScreen.tsx`

## Red / green evidence

1. Sidebar test failed with `ERR_MODULE_NOT_FOUND` before
   `BigBrainSidebar.tsx` existed, then passed after the recursive source model
   and component were added.
2. Shell test failed with `ERR_MODULE_NOT_FOUND` before `BigBrainShell.tsx`
   existed, then passed after the shared shell state and header were added.
3. The compatibility navigation test failed against the old mount-checkbox
   API, then passed after `BrainNavigation` became the Big Brain sidebar export.
4. The route test failed while `BrainScreen` still used
   `buildBrainComposition`/`BrainGraphFlow`, then passed after it loaded the live
   projected corpus and mounted `BigBrainShell`.
5. A realistic multi-root Cortex projection initially produced two vault
   groups (`2 !== 1`); it passed after the sidebar model grouped roots by vault
   and promoted Sub-Brains once.
6. Independent review found four cross-view parity defects. New red tests cover
   the original graph-first/first-file state, dynamic Brain header, synthetic
   root/Sub-Brain previews, and controlled preview wiring. The fixes make the
   shell the shared preview owner across 2D and 3D and make the Big Brain row
   open its synthetic root map.

## Verification

- Focused Task 4 tests: 9 passed, 0 failed.
- Complete Brain test suite: 74 passed, 0 failed.
- `pnpm typecheck`: passed.
- `pnpm check`: passed; only pre-existing warnings/information outside Task 4.
- `pnpm build`: passed; only Vite chunk-size/dynamic-import warnings.
- `git diff --check`: passed.

## Scope notes

- Collaboration remains intentionally absent until the Relay adapter exists.
- Task 4 consumes the source-faithful 2D graph, anatomical 3D view, and
  document flow delivered by Tasks 2, 3, and 5; it does not reimplement them.
- Final route cleanup and side-by-side visual parity are Task 6.
