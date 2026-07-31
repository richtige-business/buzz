# Deins migration rollback

No rollback source should be removed until the user explicitly approves final
cleanup.

## Preserved evidence

- Merge inventories and the final hash ledger:
  `/Users/lucrobuste/Desktop/Deins/.migration-evidence`
- Disabled launchd definition:
  `~/Library/LaunchAgents/com.agentworkspace.brainsync.plist.disabled-20260731`

The former Big Brain and Agent Workspace Cortex copies were deleted only after
the canonical Cortex passed the final additive-coverage validation. The
reference-only alternate documents remain inside the canonical Cortex at
`archive/migrations/2026-07-31-agent-workspace-alternates/`.

## Runtime rollback

Stop Buzz before rollback. Remove only the compatibility symlink at
`/Users/lucrobuste/agent-workspace/buzz`, then move
`/Users/lucrobuste/Desktop/Deins/runtime` back into the restored Agent Workspace. Verify
HEAD, branch, status, and worktrees before starting it.

## Cortex rollback

Never re-enable the bidirectional sync. Select one preserved source, inventory
it, and atomically replace the canonical Cortex only after comparing it with the
current `/Users/lucrobuste/Desktop/Deins/cortex`. Do not combine two writable Cortex
paths again.

## Code rollback

The preflight inventory and copy-attempt evidence provide path-level rollback
records. Reverse a project move individually, verify its Git object graph, and
restore the compatibility symlink before proceeding to the next project.
