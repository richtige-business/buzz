# Repository preflight

This report records repository roots and lifecycle metadata without credentials.
The detailed inventory is generated before physical transfer.

## Top-level repositories

| Repository | Current path | Lifecycle |
| --- | --- | --- |
| Buzz | `/Users/lucrobuste/agent-workspace/buzz` | active runtime |
| Agent Workspace | `/Users/lucrobuste/agent-workspace` | legacy after cutover |
| Big Brain | `/Users/lucrobuste/Desktop/big-brain` | rollback archive after cutover |

## Physical repositories currently under `cortex/code`

| Repository | Current relative path | Notes |
| --- | --- | --- |
| AgentForge onboarding | `agentforge-onboarding` | Git repository |
| Agents Connect | `agents-connect` | Git repository with two linked worktrees |
| AWP Connect frontend move | `awp-connect-frontend-move` | Git repository |
| AWP Connect registry trust | `awp-connect-registry-trust` | Git repository |
| AWP Connect | `awp-connect` | Git repository |
| Bewerbungsagent | `bewerbungsagent` | Git repository |
| Big Brain DB | `big-brain-db` | Git repository with one linked worktree |
| Bonafide Pitch | `bonafide-pitch` | Git repository |
| Connect CRM | `connect-crm` | Git repository |
| Leadgen | `leadgen` | Git repository |
| Private inference GPU clusters | `private-inference-network/gpu-clusters` | nested Git repository |
| YouTube to Skill | `yt-to-skill` | Git repository |

The source tree also contains three `.git` files belonging to linked worktrees:

- `agents-connect/.worktrees/feat-custom-gateway`
- `agents-connect/.worktrees/feat-ts-runtime`
- `big-brain-db/.worktrees/brain-vault-import`

## File Provider constraint

Reading several repository index/HEAD files through the active macOS Desktop
File Provider stalls or returns the previously observed mmap/resource-deadlock
failure. The complete filesystem inventory therefore records all 100,013
objects and defers 88,599 physical code-file hashes. Physical code will move via
same-volume inode-preserving rename where possible; Git status, `fsck`, and
worktree repair will run after the tree is outside the Desktop File Provider.
