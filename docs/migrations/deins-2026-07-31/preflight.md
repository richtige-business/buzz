# Deins migration preflight

Captured: 2026-07-31 (Europe/Berlin)

## Safety state

- Target paths absent before migration: `/Users/lucrobuste/Deins`,
  `/Users/lucrobuste/Code`, `/Users/lucrobuste/Desktop/Code`.
- Available space before staging: 14 GiB on `/System/Volumes/Data`.
- `com.agentworkspace.brainsync` was loaded but inactive.
- The service was unloaded successfully and cannot be found in `gui/501`.
- The launchd definition is preserved as
  `~/Library/LaunchAgents/com.agentworkspace.brainsync.plist.disabled-20260731`.
- Disabled plist SHA-256:
  `e268b0c22cdc516ea0781e530e6989b8c324956dbb1dc625472228179bf7638a`.

## Source repositories

### Agent Workspace

- Path: `/Users/lucrobuste/agent-workspace`
- Branch: `main`
- HEAD: `56fddf96b44fbdbaa44ee04eb81a9490fcaab21d`
- Upstream state: ahead 1, behind 80
- State: dirty, with tracked and untracked Cortex changes
- Registered worktrees: main plus seven linked feature worktrees
- Total size: 33 GiB
- Cortex size: 22 MiB
- Cortex regular-file count excluding `.DS_Store`: 298

### Big Brain

- Path: `/Users/lucrobuste/Desktop/big-brain`
- Branch: `main`
- HEAD: `4e7e4071bc26904a8eb03495690d35221f86598a`
- Upstream state: aligned with `origin/main`
- State: dirty, with tracked and untracked Cortex/asset/document changes
- Registered worktrees: main plus five stale/prunable detached registrations
- Total size: 2.7 GiB
- Cortex size: 2.5 GiB
- Physical `cortex/code` size: 2.4 GiB
- Full Cortex regular-file count excluding `.DS_Store`: 89,137

### Buzz

- Initial path: `/Users/lucrobuste/agent-workspace/buzz`
- Branch: `feat/brain-view`
- Preflight HEAD: `a77ba6423a3c2f060759f89f318bbb90f444a857`
- State: tracked tree clean; existing `.superpowers/sdd/` reports are untracked
- Registered worktrees: main checkout plus one detached Codex worktree
- Total size: 24 GiB, primarily generated Rust build targets

## Important interpretation

The Big Brain full Cortex count includes the physical code working trees. The
complete inventory preserves and verifies them, but the Knowledge Cortex
comparison and publication exclude only the top-level `code/` subtree. Physical
code is transferred separately to `/Users/lucrobuste/Code` and represented in
the canonical Cortex through repository registry notes.

## Inventory result

- Agent Workspace Cortex entries: 412
- Big Brain Knowledge Cortex entries (physical `code/` excluded): 785
- Big Brain full preservation entries: 100,013
- Physical code files whose hashes are deferred to transfer verification: 88,599
- Identical Knowledge entries: 203
- Big Brain-only Knowledge entries: 414
- Agent Workspace-only Knowledge entries: 41
- Differing shared Knowledge entries: 168
- Current raw inventory location:
  `/Users/lucrobuste/Desktop/Deins/.migration-evidence/preflight`

The raw JSON evidence is intentionally not committed to Buzz because relative
paths can themselves contain private information.
