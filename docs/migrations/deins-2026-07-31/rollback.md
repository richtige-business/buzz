# Deins migration rollback

No rollback source should be removed until the user explicitly approves final
cleanup.

## Preserved sources

- Big Brain rollback tree: `/Users/lucrobuste/Desktop/big-brain`
- Agent Workspace Cortex source:
  `/Users/lucrobuste/Deins/.migration-evidence/source-cortex-agent-workspace`
- Merge inventories, ledgers, conflicts, and partial copy attempts:
  `/Users/lucrobuste/Deins/.migration-evidence`
- Disabled launchd definition:
  `~/Library/LaunchAgents/com.agentworkspace.brainsync.plist.disabled-20260731`

## Runtime rollback

Stop Buzz before rollback. Remove only the compatibility symlink at
`/Users/lucrobuste/agent-workspace/buzz`, then move
`/Users/lucrobuste/Deins/runtime` back into the restored Agent Workspace. Verify
HEAD, branch, status, and worktrees before starting it.

## Cortex rollback

Never re-enable the bidirectional sync. Select one preserved source, inventory
it, and atomically replace the canonical Cortex only after comparing it with the
current `/Users/lucrobuste/Deins/cortex`. Do not combine two writable Cortex
paths again.

## Code rollback

The preflight inventory and copy-attempt evidence provide path-level rollback
records. Reverse a project move individually, verify its Git object graph, and
restore the compatibility symlink before proceeding to the next project.
