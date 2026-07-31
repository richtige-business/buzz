# Deins migration validation

## Cortex

- Canonical path resolves to `/Users/lucrobuste/Desktop/Deins/cortex`.
- 785 primary entries, 41 secondary-only paths, 168 alternate candidates, and
  168 ledger rows passed hash-based coverage validation.
- 617 Markdown files are currently visible, including the reference-only
  migration archive.
- Desktop Cortex/path tests: 11 passed.
- Native Tauri Cortex tests: 12 passed.
- The complete Desktop suite: 3,839 passed, 0 failed.

## Runtime and compatibility paths

- Buzz HEAD and branch were unchanged across the move to `Deins/runtime`.
- Existing tracked and untracked worktree changes were preserved.
- Old Buzz, Agent Workspace, Cortex, Desktop Code, and Desktop Brain paths all
  resolve to their intended canonical or legacy destinations.
- `com.agentworkspace.brainsync` is absent from the user launchd domain.

## Code

- The canonical Code tree matched the 100,012 preflight objects below
  `cortex/code`: zero missing and zero extra before the `legacy/` directory was
  added.
- Ten main Git repositories passed `git fsck --no-dangling`.
- Five linked worktrees had their absolute Git pointers repaired and now return
  a valid `git status`; their prior uncommitted changes remain present.
- All 16 remaining Cortex repository-registry paths resolve. The obsolete Big
  Brain rollback record was removed with the old app.

## Open quality finding

`pnpm typecheck` currently fails in the parallel Brain 3D implementation because
TypeScript declarations are missing for `three`, `OrbitControls.js`, and
`RoomEnvironment.js`. This is unrelated to the filesystem/path migration; the
complete JavaScript test suite passes. The concurrently edited Brain files were
not modified as part of this migration.
