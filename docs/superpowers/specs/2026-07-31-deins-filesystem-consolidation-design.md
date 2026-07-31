# Deins filesystem consolidation — design

## Intent

Consolidate the current Buzz, Agent Workspace, and Big Brain layout into one
clear personal system with exactly one authoritative Cortex. Preserve all user
data, including private overlays, credentials, raw material, assets, and local
configuration. Retire the bidirectional Cortex sync that allowed the two copies
to drift.

This migration changes filesystem organization only. Product renaming inside
source code and removal of legacy application features are separate programs.

## Target layout

```text
/Users/lucrobuste/Deins/
├── runtime/                         # active Buzz repository and Deins runtime
└── cortex/                          # sole authoritative Knowledge Cortex

/Users/lucrobuste/Code/
├── <active product repositories>/  # repositories extracted from legacy code/
└── legacy/
    └── agent-workspace/             # old Next.js Big Brain runtime, reference-only

/Users/lucrobuste/Desktop/Code
    -> /Users/lucrobuste/Code        # Finder convenience symlink
```

`Deins` is not itself a Git repository. `runtime`, `cortex`, and each repository
under `Code` retain independent version-control boundaries.

The physical repositories do not live inside the Cortex. The Cortex instead
contains a searchable repository registry under:

```text
cortex/brains/products-brain/repository-registry/
├── index.md
└── <repository>.md
```

The registry records purpose, local relative path, remote, lifecycle status,
product/Brain ownership, relevant commands, dependencies, and documentation.
It includes the legacy Agent Workspace with `status: legacy` and
`usage: reference-only`.

## Source roles

### Buzz

`/Users/lucrobuste/agent-workspace/buzz` is the active product repository. It
moves to `/Users/lucrobuste/Deins/runtime` and remains the sole active Deins
runtime. Its current branch, uncommitted files, Git metadata, and linked
worktree registrations must be preserved.

### Agent Workspace

`/Users/lucrobuste/agent-workspace` currently combines four unrelated concerns:
the old Next.js Big Brain application, one Cortex copy, the nested Buzz
repository, and multiple build/worktree directories.

After extracting Buzz and merging its Cortex copy:

- the old Next.js application remains available as the legacy
  `agent-workspace` repository under `/Users/lucrobuste/Code/legacy/`;
- the nested Buzz directory is not duplicated inside the legacy copy;
- generated caches and build outputs are never treated as canonical source;
- existing worktrees are inventoried and either repaired at their new absolute
  paths or retained in a rollback snapshot until they can be retired safely;
- the repository is indexed in the Cortex but is not the active runtime.

### Big Brain

`/Users/lucrobuste/Desktop/big-brain/cortex` is the personal-content merge
baseline because it contains recent Bonafide and other private knowledge. The
Big Brain repository is not the final canonical location: keeping an active Git
repository on the macOS Desktop has already produced File Provider/index mmap
errors, and its name is obsolete after the Deins migration.

The remaining Big Brain repository, after its Cortex and code repositories are
preserved, becomes a rollback artifact. It is not deleted during the initial
migration.

## Cortex consolidation

The final `/Users/lucrobuste/Deins/cortex` is assembled in a staging directory
and published only after validation.

1. Stop and unload `com.agentworkspace.brainsync` before reading migration
   inputs.
2. Record Git status, branches, remotes, worktrees, file counts, and checksums
   for both source Cortex trees.
3. Use `Desktop/big-brain/cortex` as the merge baseline.
4. Add paths present only in `agent-workspace/cortex`.
5. For shared paths with different contents, perform a content-aware merge.
   Modification time alone never decides a conflict.
6. Preserve files unique to either side, including `*.local.md`, credentials,
   hidden configuration, raw material, assets, and documentation.
7. Never expose credential contents in command output, reports, or commits.
   Preserve existing file permissions and ignore rules.
8. Produce a migration report listing every added, merged, renamed, deferred,
   or conflicting path without including secret contents.
9. Point Buzz directly at the final Cortex and permanently retire the two-way
   sync.

No source Cortex is deleted or overwritten during this process. Ambiguous
content conflicts are retained as explicit side-by-side candidates and block
publication until resolved.

Raw inventories, path-level comparisons, and alternate candidates remain under
the private `/Users/lucrobuste/Deins/.migration-evidence` tree. Only aggregated,
non-sensitive results are committed to the Buzz repository because filenames
can themselves contain private information.

## Code repository migration and index

Repositories currently below `Desktop/big-brain/cortex/code` move to
`/Users/lucrobuste/Code`. They remain independent Git repositories. Nested
worktrees, symlinks, ignored files, credentials, and uncommitted work are
preserved.

Repositories are not symlinked into the Cortex. This prevents Cortex watchers,
search, backup, and graph derivation from traversing Git objects, dependencies,
virtual environments, build targets, and worktrees.

Each repository gets a Cortex registry record with a path relative to the
configured code root. The single local code-root setting points to
`/Users/lucrobuste/Code`; a Desktop symlink provides convenient Finder access
without placing active repositories in the Desktop File Provider domain.

## Compatibility and cutover

The cutover keeps temporary compatibility paths so existing tools and open
sessions do not fail immediately:

- the old Buzz path may temporarily resolve to `Deins/runtime`;
- the old Agent Workspace Cortex path may temporarily resolve to
  `Deins/cortex`;
- `Desktop/brain/agent-workspace` is repointed or retired after consumers are
  updated;
- hard-coded paths in Buzz, launchd definitions, local tool configuration, and
  Cortex documentation are updated to their final locations.

Compatibility symlinks are documented and removed only after a later audit
shows no remaining consumers.

## Validation

Before publishing the new layout:

- compare source and destination inventories and checksums;
- confirm that no unique source file is absent from the staged result;
- confirm that private/local files and permissions survived;
- run Git integrity and status checks for every moved repository;
- verify linked worktree registrations or explicitly record deferred repairs;
- open the Cortex through Buzz and verify import, search, navigation, 2D graph,
  3D graph, editing, filesystem watching, and reload;
- verify the repository registry resolves every local repository path;
- run the focused Cortex desktop tests and relevant Buzz quality gates;
- verify the scheduled bidirectional sync is unloaded and cannot restart.

## Rollback and deletion policy

Migration is copy/verify/cutover first, cleanup later. Original locations remain
recoverable until the new Runtime and Cortex have operated successfully through
an observation period and the user separately approves deletion.

Generated caches may be identified as reclaimable space, but they are not
deleted as part of the first cutover. No old repository, worktree, Cortex tree,
or credential file is destructively removed by this design.
