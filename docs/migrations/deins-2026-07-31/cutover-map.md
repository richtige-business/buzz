# Deins cutover map

Completed: 2026-07-31 (Europe/Berlin)

| Role | Canonical physical path | Compatibility path |
| --- | --- | --- |
| Buzz / Deins runtime | `/Users/lucrobuste/Desktop/Deins/runtime` | `/Users/lucrobuste/agent-workspace/buzz` |
| Knowledge Cortex | `/Users/lucrobuste/Desktop/Deins/cortex` | `/Users/lucrobuste/agent-workspace/cortex` |
| Code root | `/Users/lucrobuste/Code` | `/Users/lucrobuste/Desktop/Code` |
| Legacy Agent Workspace | `/Users/lucrobuste/Code/legacy/agent-workspace` | `/Users/lucrobuste/agent-workspace` |

The former Agent Workspace Cortex and Big Brain copies were removed after final
validation. Their former live paths resolve to the canonical Cortex where
compatibility is required.

The disabled `com.agentworkspace.brainsync` launch definition remains preserved
as `~/Library/LaunchAgents/com.agentworkspace.brainsync.plist.disabled-20260731`.
