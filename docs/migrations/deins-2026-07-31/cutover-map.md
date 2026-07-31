# Deins cutover map

Completed: 2026-07-31 (Europe/Berlin)

| Role | Canonical physical path | Compatibility path |
| --- | --- | --- |
| Buzz / Deins runtime | `/Users/lucrobuste/Deins/runtime` | `/Users/lucrobuste/agent-workspace/buzz` |
| Knowledge Cortex | `/Users/lucrobuste/Deins/cortex` | `/Users/lucrobuste/agent-workspace/cortex` |
| Code root | `/Users/lucrobuste/Code` | `/Users/lucrobuste/Desktop/Code` |
| Legacy Agent Workspace | `/Users/lucrobuste/Code/legacy/agent-workspace` | `/Users/lucrobuste/agent-workspace` |
| Legacy Big Brain | `/Users/lucrobuste/Desktop/big-brain` | `/Users/lucrobuste/Code/legacy/big-brain` |

The Agent Workspace Cortex source copy is preserved at
`/Users/lucrobuste/Deins/.migration-evidence/source-cortex-agent-workspace`.
Its former live path now resolves to the canonical Cortex. Big Brain remains a
read-only rollback source and is not synchronized with the canonical Cortex.

The disabled `com.agentworkspace.brainsync` launch definition remains preserved
as `~/Library/LaunchAgents/com.agentworkspace.brainsync.plist.disabled-20260731`.

