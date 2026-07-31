# Cortex consolidation ledger

The canonical Knowledge Cortex was published at `/Users/lucrobuste/Desktop/Deins/cortex`
on 2026-07-31. The operation was additive and neither source tree was deleted.

## Result

- Primary baseline: `/Users/lucrobuste/Desktop/big-brain/cortex` excluding the
  physical top-level `code/` directory.
- Secondary source: `/Users/lucrobuste/agent-workspace/cortex`.
- 203 shared inventory entries were identical.
- 414 entries existed only in Big Brain and were retained.
- 41 entries existed only in Agent Workspace and were added.
- 168 shared file paths differed.
- 14 differing files were proven to be secondary-only changes against a
  reliable Git base and were applied to their canonical paths.
- 154 files could not be merged automatically without semantic risk: 151
  Markdown documents and three `.DS_Store` files. Their Big Brain versions
  remain canonical.

Every one of the 168 Agent Workspace candidates is preserved inside the same
Cortex under
`archive/migrations/2026-07-31-agent-workspace-alternates/files/`. This archive
is reference-only and is not a second live Cortex.

The private machine-readable ledger records primary, base, secondary, and
result SHA-256 values without serializing file contents:
`/Users/lucrobuste/Desktop/Deins/.migration-evidence/cortex-merge-ledger-v2.json`.

## Validation

The published candidate passed the following coverage assertions:

- 785 primary inventory entries validated;
- 41 secondary-only paths validated;
- 168 alternate candidates validated byte-for-byte;
- 168 merge-ledger rows validated.
