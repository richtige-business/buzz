# Deins Filesystem Consolidation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create one authoritative Cortex at `/Users/lucrobuste/Deins/cortex`, move Buzz to `/Users/lucrobuste/Deins/runtime`, organize physical repositories below `/Users/lucrobuste/Code`, and preserve every source-side file until a separately approved cleanup.

**Architecture:** The migration is inventory-first and additive. A staging Cortex begins as a byte-preserving copy of the personal Big Brain Cortex, receives all unique Agent Workspace content, and publishes only after every differing shared file is classified and resolved without dropping unique material. Runtime and repositories retain independent Git boundaries; the Cortex indexes repositories through Markdown records instead of traversing their working trees.

**Tech Stack:** macOS filesystem, Git, POSIX shell, Node.js, Rust/Tauri 2, React 19, Markdown Cortex documents.

## Global Constraints

- Never delete, reset, overwrite, or discard a source-side file during initial migration.
- Preserve `*.local.md`, credentials, hidden files, raw material, assets, local configuration, symlinks, permissions, Git metadata, ignored files, and uncommitted work.
- Never print credential contents in terminal output, reports, or commits.
- Modification time alone never decides a content conflict.
- The two-way `com.agentworkspace.brainsync` job must be unloaded before staging begins and must not restart.
- `/Users/lucrobuste/Deins/cortex` is published only when every shared-path difference has a recorded resolution and inventory verification reports no missing source-only path.
- Original repositories remain recoverable until a later, separately approved cleanup.
- Activate the repository Hermit environment before Git commands in Buzz.

---

## File map

| Path | Responsibility |
| --- | --- |
| `scripts/deins-migration/inventory.mjs` | Secret-safe file inventory with type, mode, size, and SHA-256 for regular files. |
| `scripts/deins-migration/inventory.test.mjs` | Tests regular files, hidden files, symlinks, modes, and deterministic output. |
| `scripts/deins-migration/compare-cortex.mjs` | Classifies identical, source-only, and conflicting relative paths without copying content into reports. |
| `scripts/deins-migration/compare-cortex.test.mjs` | Tests additive path classification and ensures conflict reports contain no file content. |
| `/Users/lucrobuste/Deins/.migration-evidence/` | Private raw inventories, path comparisons, alternates, and checksum evidence; never committed to Buzz. |
| `docs/migrations/deins-2026-07-31/` | Aggregated non-sensitive preflight, conflict summary, cutover map, validation report, and rollback instructions. |
| `desktop/src/features/brain/lib/cortexPath.ts` | Final default Cortex location. |
| `desktop/src/features/brain/lib/cortexPath.test.mjs` | Regression test for the final default and local override behavior. |
| `/Users/lucrobuste/Deins/.staging/cortex/` | Additive Cortex staging tree; never a source path. |
| `/Users/lucrobuste/Deins/cortex/` | Published single authoritative Cortex. |
| `/Users/lucrobuste/Deins/runtime/` | Active Buzz/Deins repository. |
| `/Users/lucrobuste/Code/` | Physical product repositories. |
| `/Users/lucrobuste/Code/legacy/agent-workspace/` | Old Next.js Big Brain runtime and its retained worktrees/build state. |
| `/Users/lucrobuste/Code/legacy/big-brain/` | Retained Big Brain repository after cutover. |
| `/Users/lucrobuste/Desktop/Code` | Finder convenience symlink to `/Users/lucrobuste/Code`. |

## Task 1: Add deterministic, secret-safe migration audit tools

**Files:**
- Create: `scripts/deins-migration/inventory.mjs`
- Create: `scripts/deins-migration/inventory.test.mjs`
- Create: `scripts/deins-migration/compare-cortex.mjs`
- Create: `scripts/deins-migration/compare-cortex.test.mjs`

**Interfaces:**
- Produces: `inventoryTree(root: string): Promise<InventoryEntry[]>`
- Produces: `compareInventories(primary, secondary): CortexComparison`
- `InventoryEntry` contains only `path`, `type`, `mode`, `size`, `sha256`, and optional `target`; it never contains file content.
- `CortexComparison` contains `identical`, `onlyPrimary`, `onlySecondary`, and `different` relative paths.

- [ ] **Step 1: Write failing inventory tests**

Create fixtures in a temporary directory and assert that hidden files, executable modes, empty files, and symlinks are represented deterministically while contents are absent from serialized output.

```js
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { inventoryTree } from "./inventory.mjs";

test("inventories hidden files, modes, empty files, and symlinks without contents", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "deins-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, ".hidden"), "credential-value");
  await writeFile(path.join(root, "empty.md"), "");
  await mkdir(path.join(root, "nested"));
  await writeFile(path.join(root, "nested", "run.sh"), "#!/bin/sh\n");
  await chmod(path.join(root, "nested", "run.sh"), 0o755);
  await symlink("empty.md", path.join(root, "link"));

  const entries = await inventoryTree(root);

  assert.deepEqual(entries.map((entry) => entry.path), [
    ".hidden",
    "empty.md",
    "link",
    "nested",
    "nested/run.sh",
  ]);
  assert.equal(JSON.stringify(entries).includes("credential-value"), false);
  assert.equal(entries.find((entry) => entry.path === "link").type, "symlink");
  assert.equal(entries.find((entry) => entry.path === "nested/run.sh").mode, 0o755);
});
```

- [ ] **Step 2: Run the inventory test and verify RED**

Run:

```bash
node --test scripts/deins-migration/inventory.test.mjs
```

Expected: failure with `ERR_MODULE_NOT_FOUND` for `inventory.mjs`.

- [ ] **Step 3: Implement inventory traversal**

Use `node:fs/promises` `lstat`, `readdir`, `readlink`, and streaming SHA-256. Do not follow symlinks. Sort directory entries and final output by relative POSIX path. Mask modes with `0o7777` and hash regular-file bytes only.

```js
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readlink, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

async function hashFile(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

export async function inventoryTree(root) {
  const entries = [];
  async function walk(relativeDirectory) {
    const absoluteDirectory = path.join(root, relativeDirectory);
    const names = (await readdir(absoluteDirectory)).sort();
    for (const name of names) {
      const relativeNative = path.join(relativeDirectory, name);
      const relative = relativeNative.split(path.sep).join("/");
      const absolute = path.join(root, relativeNative);
      const stat = await lstat(absolute);
      const common = {
        path: relative,
        mode: stat.mode & 0o7777,
        size: stat.size,
      };
      if (stat.isSymbolicLink()) {
        entries.push({ ...common, type: "symlink", target: await readlink(absolute) });
      } else if (stat.isDirectory()) {
        entries.push({ ...common, type: "directory" });
        await walk(relativeNative);
      } else if (stat.isFile()) {
        entries.push({ ...common, type: "file", sha256: await hashFile(absolute) });
      } else {
        entries.push({ ...common, type: "other" });
      }
    }
  }
  await walk("");
  return entries.sort((left, right) => left.path.localeCompare(right.path));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [root, output] = process.argv.slice(2);
  if (!root || !output) throw new Error("usage: inventory.mjs <root> <output.json>");
  await writeFile(output, `${JSON.stringify(await inventoryTree(root), null, 2)}\n`, {
    flag: "wx",
  });
}
```

- [ ] **Step 4: Write failing comparison tests**

Cover one identical file, one primary-only file, one secondary-only file, one different file, and a type mismatch. Assert the JSON comparison never contains fixture contents.

```js
import assert from "node:assert/strict";
import test from "node:test";

import { compareInventories } from "./compare-cortex.mjs";

const file = (path, sha256) => ({ path, type: "file", mode: 0o644, size: 1, sha256 });

test("classifies paths without serializing file contents", () => {
  const primary = [
    file("changed.md", "primary-hash"),
    file("same.md", "same-hash"),
    file("primary.md", "primary-only-hash"),
    file("type-mismatch", "file-hash"),
  ];
  const secondary = [
    file("changed.md", "secondary-hash"),
    file("same.md", "same-hash"),
    file("secondary.md", "secondary-only-hash"),
    { path: "type-mismatch", type: "directory", mode: 0o755, size: 0 },
  ];

  const comparison = compareInventories(primary, secondary);

  assert.deepEqual(comparison.onlyPrimary, ["primary.md"]);
  assert.deepEqual(comparison.onlySecondary, ["secondary.md"]);
  assert.deepEqual(comparison.different, ["changed.md", "type-mismatch"]);
  assert.deepEqual(comparison.identical, ["same.md"]);
  assert.equal(JSON.stringify(comparison).includes("secret-file-content"), false);
});
```

- [ ] **Step 5: Implement comparison classification and CLIs**

The inventory CLI accepts `<root> <output.json>`. The comparison CLI accepts
`<primary-inventory.json> <secondary-inventory.json> <output.json>` and writes
only metadata and relative paths.

```js
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

function equalEntry(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function compareInventories(primary, secondary) {
  const primaryByPath = new Map(primary.map((entry) => [entry.path, entry]));
  const secondaryByPath = new Map(secondary.map((entry) => [entry.path, entry]));
  const allPaths = [...new Set([...primaryByPath.keys(), ...secondaryByPath.keys()])].sort();
  const comparison = {
    identical: [],
    onlyPrimary: [],
    onlySecondary: [],
    different: [],
  };
  for (const relativePath of allPaths) {
    const primaryEntry = primaryByPath.get(relativePath);
    const secondaryEntry = secondaryByPath.get(relativePath);
    if (!secondaryEntry) comparison.onlyPrimary.push(relativePath);
    else if (!primaryEntry) comparison.onlySecondary.push(relativePath);
    else if (equalEntry(primaryEntry, secondaryEntry)) comparison.identical.push(relativePath);
    else comparison.different.push(relativePath);
  }
  return comparison;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [primaryPath, secondaryPath, output] = process.argv.slice(2);
  if (!primaryPath || !secondaryPath || !output) {
    throw new Error("usage: compare-cortex.mjs <primary.json> <secondary.json> <output.json>");
  }
  const primary = JSON.parse(await readFile(primaryPath, "utf8"));
  const secondary = JSON.parse(await readFile(secondaryPath, "utf8"));
  await writeFile(output, `${JSON.stringify(compareInventories(primary, secondary), null, 2)}\n`, {
    flag: "wx",
  });
}
```

- [ ] **Step 6: Run focused tests and repository checks**

Run:

```bash
node --test scripts/deins-migration/inventory.test.mjs scripts/deins-migration/compare-cortex.test.mjs
```

Expected: all tests pass.

- [ ] **Step 7: Commit audit tooling**

```bash
git add scripts/deins-migration
git commit -s -m "chore: add Deins migration audit tools"
```

## Task 2: Freeze sync and capture immutable preflight evidence

**Files:**
- Create: `docs/migrations/deins-2026-07-31/preflight.md`
- Create privately: `/Users/lucrobuste/Deins/.migration-evidence/preflight/inventory-agent-workspace-cortex.json`
- Create privately: `/Users/lucrobuste/Deins/.migration-evidence/preflight/inventory-big-brain-cortex.json`
- Create privately: `/Users/lucrobuste/Deins/.migration-evidence/preflight/inventory-big-brain-cortex-full.json`
- Create privately: `/Users/lucrobuste/Deins/.migration-evidence/preflight/cortex-comparison.json`
- Create: `docs/migrations/deins-2026-07-31/repositories.md`

**Interfaces:**
- Consumes the Task 1 CLIs.
- Produces the evidence used to gate staging, conflict resolution, and cutover.

- [ ] **Step 1: Record disk capacity and exact source identities**

Record `df -h`, canonical paths, directory sizes, Git branch/remotes/status, and
worktree lists. Use `git -c core.preloadindex=false -c core.fscache=false
-c core.untrackedcache=false` for Big Brain to avoid its known File Provider
index mmap failure. Never include environment-variable values or file contents.

- [ ] **Step 2: Unload the two-way sync**

Run `launchctl bootout` for `com.agentworkspace.brainsync`, then verify
`launchctl print` cannot find the service. Move the active plist to a disabled
filename only after its contents and checksum have been recorded in
`preflight.md`.

- [ ] **Step 3: Generate both Cortex inventories and the comparison**

Run the Task 1 inventory CLI twice for Big Brain: one complete preservation
inventory with `--metadata-only-prefix=code` and one Knowledge Cortex inventory
with `--exclude-prefix=code`. The first records every physical code path, mode,
type, and size while deferring expensive content hashes to the verified transfer;
this avoids known Desktop File Provider stalls. Run the Agent Workspace inventory
without that exclusion because it has no physical top-level `code/` subtree.
Compare only the two Knowledge Cortex inventories:

```text
/Users/lucrobuste/agent-workspace/cortex
/Users/lucrobuste/Desktop/big-brain/cortex
```

Then run the comparison CLI with Big Brain as primary and Agent Workspace as
secondary. The complete Big Brain inventory gates preservation of physical code;
the Knowledge comparison gates Cortex consolidation. Store only secret-safe
metadata in the private Deins evidence tree. Commit only aggregated counts and
non-sensitive conclusions to the Buzz documentation tree because path names can
themselves be private.

- [ ] **Step 4: Inventory repository roots**

Find every `.git` file or directory below
`/Users/lucrobuste/Desktop/big-brain/cortex/code` without traversing Git object
stores. Record root path, remote URL, branch, dirty/clean status, worktrees, and
size. Record Agent Workspace and Buzz separately.

- [ ] **Step 5: Verify sources stayed unchanged**

Regenerate both Cortex inventories and compare them byte-for-byte with the
Step 3 inventory files. Any change aborts staging and requires a fresh preflight.

- [ ] **Step 6: Commit non-secret preflight evidence**

```bash
git add docs/migrations/deins-2026-07-31
git commit -s -m "docs: capture Deins migration preflight"
```

## Task 3: Assemble the additive canonical Cortex in staging

**Files:**
- Create: `docs/migrations/deins-2026-07-31/conflict-ledger.md`
- Create outside repo: `/Users/lucrobuste/Deins/.staging/cortex/`
- Create outside repo: `/Users/lucrobuste/Deins/.staging/agent-workspace-alternates/`

**Interfaces:**
- Consumes the Task 2 inventories and comparison.
- Produces a staged Cortex plus one explicit ledger entry per differing shared path.

- [ ] **Step 1: Create an empty staging boundary**

Create `/Users/lucrobuste/Deins/.staging` only after confirming neither
`/Users/lucrobuste/Deins/cortex` nor `/Users/lucrobuste/Deins/runtime` exists.
If any target exists, stop and inventory it instead of overwriting it.

- [ ] **Step 2: Copy the Big Brain Knowledge baseline byte-for-byte**

Copy `/Users/lucrobuste/Desktop/big-brain/cortex/` to the staging Cortex with
archive semantics that preserve modes, timestamps, extended attributes, and
symlinks, while excluding only the physical top-level `code/` subtree. Do not
use `--delete`. The complete preservation inventory from Task 2 continues to
cover that subtree until Task 5 transfers and verifies it under `~/Code`.

- [ ] **Step 3: Add every Agent Workspace-only path**

For every path in `onlySecondary`, copy the source object into the same relative
staging path. Refuse to copy if a destination object unexpectedly exists.

- [ ] **Step 4: Preserve every differing Agent Workspace candidate**

For every path in `different`, copy the Agent Workspace object to
`.staging/agent-workspace-alternates/<relative-path>`. The primary candidate
already exists in the staged Cortex. This guarantees both byte sequences remain
available throughout resolution.

- [ ] **Step 5: Classify every shared-path difference**

Add one ledger row per path with exactly one classification:

```text
metadata-only | primary-only-change | secondary-only-change |
independent-additive-changes | semantic-conflict | type-conflict
```

Use Git file history from both repositories to locate a common historical byte
sequence where possible. A side is `*-only-change` only when the other side is
byte-identical to that common sequence.

- [ ] **Step 6: Resolve with lossless rules**

- `metadata-only`: normalize frontmatter only when body bytes are identical;
  preserve the newer `last_updated` and union tags/links.
- `primary-only-change`: keep the Big Brain candidate.
- `secondary-only-change`: replace the staged candidate with the Agent Workspace
  candidate after recording both hashes.
- `independent-additive-changes`: create a merged Markdown file that contains
  the union of unique sections, paragraphs, list entries, links, and frontmatter
  arrays. Preserve both originals in the staging alternates until final validation.
- `semantic-conflict`: preserve current canonical claims and move superseded but
  still informative claims into an explicitly dated `History` or `Superseded`
  section; never silently drop a unique claim.
- `type-conflict`: block publication until the path is renamed so both objects
  survive.

Each ledger row records primary hash, secondary hash, result hash,
classification, and a one-sentence non-secret rationale.

- [ ] **Step 7: Re-inventory and prove additive coverage**

Generate the staged inventory. Assert every `onlyPrimary` path and every
`onlySecondary` path appears at the canonical relative path with its original
hash unless the ledger records an intentional merged result. Assert every
`different` path has a ledger row and preserved alternate candidate.

- [ ] **Step 8: Commit the conflict ledger**

```bash
git add docs/migrations/deins-2026-07-31/conflict-ledger.md
git commit -s -m "docs: resolve Cortex migration conflicts"
```

## Task 4: Publish the Cortex and create the repository registry

**Files:**
- Create in staged Cortex: `brains/products-brain/repository-registry/index.md`
- Create in staged Cortex: `brains/products-brain/repository-registry/<repository>.md`
- Create: `docs/migrations/deins-2026-07-31/repository-path-map.md`

**Interfaces:**
- Consumes the repository inventory and fully resolved staging Cortex.
- Produces path records relative to `/Users/lucrobuste/Code`.

- [ ] **Step 1: Build registry records before moving repositories**

Each record uses this frontmatter contract:

```yaml
---
type: repository
id: repo-<stable-slug>
status: active
code_root: /Users/lucrobuste/Code
relative_path: <relative/path>
remote: <git-remote-or-null>
brain: "[[../products-brain]]"
---
```

The Agent Workspace record uses `status: legacy` and
`usage: reference-only`. Do not include secrets or remote credentials.

- [ ] **Step 2: Validate registry uniqueness and path safety**

Reject duplicate IDs, absolute `relative_path` values, `..` path segments, and
records whose resolved path would escape `/Users/lucrobuste/Code`.

- [ ] **Step 3: Publish the Cortex atomically**

After Task 3 passes, rename `/Users/lucrobuste/Deins/.staging/cortex` to
`/Users/lucrobuste/Deins/cortex`. Do not remove the alternate candidates or
source Cortex trees.

- [ ] **Step 4: Verify Buzz can read the published Cortex at the new path**

Run focused native import and desktop source tests, then invoke the import path
against `/Users/lucrobuste/Deins/cortex`. Record file/module counts without
printing document contents.

## Task 5: Move physical code without deleting source content

**Files:**
- Modify outside repo: `/Users/lucrobuste/Code/`
- Modify outside repo: `/Users/lucrobuste/Desktop/Code`
- Update: `docs/migrations/deins-2026-07-31/repository-path-map.md`

**Interfaces:**
- Consumes the Task 2 repository inventory and Task 4 registry.
- Produces verified physical paths for every indexed repository.

- [ ] **Step 1: Create `/Users/lucrobuste/Code` and reserve legacy paths**

Abort if an un-inventoried target object already occupies any planned path.
Create `/Users/lucrobuste/Code/legacy` without altering sources.

- [ ] **Step 2: Transfer the legacy `cortex/code` tree with verification**

Copy first with archive semantics and no delete flag. Re-run repository Git
status and inventory at destination. Only after source and destination match may
the original physical directory be replaced by a temporary compatibility
symlink; the retained Big Brain repository remains the rollback record.

- [ ] **Step 3: Verify every repository independently**

For each repository record, run `git rev-parse --show-toplevel`, `git status
--short --branch`, remote inspection, and `git fsck --no-dangling`. Compare dirty
paths with preflight so uncommitted work is unchanged.

- [ ] **Step 4: Create the Desktop convenience symlink**

Create `/Users/lucrobuste/Desktop/Code -> /Users/lucrobuste/Code` only if the
Desktop target does not already exist. Resolve the symlink and verify it points
to the canonical Code root.

- [ ] **Step 5: Verify all Cortex registry paths resolve**

Resolve each `code_root + relative_path` and compare it with the path map. A
missing or mismatched path blocks runtime cutover.

## Task 6: Cut over Buzz runtime and preserve legacy Agent Workspace

**Files:**
- Modify outside repo: `/Users/lucrobuste/Deins/runtime`
- Modify outside repo: `/Users/lucrobuste/Code/legacy/agent-workspace`
- Modify outside repo: `/Users/lucrobuste/agent-workspace`
- Modify outside repo: `/Users/lucrobuste/Code/legacy/big-brain`
- Create: `docs/migrations/deins-2026-07-31/cutover-map.md`

**Interfaces:**
- Produces the final runtime location and compatibility paths used by current tools.

- [ ] **Step 1: Re-run preflight immediately before cutover**

Regenerate source inventories and Git status. If anything changed after Task 2,
refresh staging and conflict resolution before continuing.

- [ ] **Step 2: Move Buzz as one Git repository**

Move `/Users/lucrobuste/agent-workspace/buzz` to
`/Users/lucrobuste/Deins/runtime` on the same filesystem. Immediately create a
temporary compatibility symlink at the old Buzz path. Verify `HEAD`, branch,
status, remote, hooks, and linked worktree registrations.

- [ ] **Step 3: Move the remaining Agent Workspace intact to legacy Code**

After Buzz and Cortex have canonical destinations, move the remaining
`/Users/lucrobuste/agent-workspace` tree to
`/Users/lucrobuste/Code/legacy/agent-workspace`. Recreate
`/Users/lucrobuste/agent-workspace` as a compatibility directory containing:

```text
buzz   -> /Users/lucrobuste/Deins/runtime
cortex -> /Users/lucrobuste/Deins/cortex
```

No file from the legacy Agent Workspace is deleted. Repair its worktree
administrative paths with `git worktree repair` and verify every retained branch.

- [ ] **Step 4: Relocate the remaining Big Brain repository**

Move the retained `/Users/lucrobuste/Desktop/big-brain` repository to
`/Users/lucrobuste/Code/legacy/big-brain` after its Cortex and code inventories
have verified destinations. Create no live Cortex sync back to it.

- [ ] **Step 5: Repair Desktop brain navigation**

Point `/Users/lucrobuste/Desktop/brain/agent-workspace` to the compatibility
directory or replace it with a documented Deins alias. Preserve `hmrl-site` and
other unrelated Desktop Brain contents unchanged.

- [ ] **Step 6: Record every old-to-new mapping and rollback command**

The cutover map lists inode/device where useful, old path, new path,
compatibility symlink, Git HEAD, and verification result. It contains no secret
values.

## Task 7: Update Buzz and Cortex path consumers

**Files:**
- Modify: `desktop/src/features/brain/lib/cortexPath.ts`
- Create or modify: `desktop/src/features/brain/lib/cortexPath.test.mjs`
- Modify in canonical Cortex: path references in operational Markdown
- Modify outside repo: disabled launchd configuration documentation

**Interfaces:**
- Produces: `DEFAULT_CORTEX_PATH = "/Users/lucrobuste/Deins/cortex"`

- [ ] **Step 1: Write a failing default-path test**

```js
assert.equal(DEFAULT_CORTEX_PATH, "/Users/lucrobuste/Deins/cortex");
```

Also prove an existing `brain.cortexPath` localStorage override still wins.

- [ ] **Step 2: Run the focused test and verify RED**

Expected: current default is `/Users/lucrobuste/agent-workspace/cortex`.

- [ ] **Step 3: Update the default and operational references**

Change only path consumers. Do not rename product identifiers or perform
unrelated refactors. Replace sync documentation with a retired migration note;
do not install a new bidirectional job.

- [ ] **Step 4: Run focused desktop and native Cortex tests**

Run the path test, Cortex source/composition tests, pipeline tests, and Tauri
Cortex command tests. Expected: all pass.

- [ ] **Step 5: Commit path cutover changes**

```bash
git add desktop/src/features/brain/lib/cortexPath.ts desktop/src/features/brain/lib/cortexPath.test.mjs
git commit -s -m "chore: point Buzz at canonical Deins Cortex"
```

Commit canonical Cortex documentation in its own repository only after checking
that credentials and ignored local files are not staged.

## Task 8: End-to-end validation and handoff

**Files:**
- Create: `docs/migrations/deins-2026-07-31/validation.md`
- Create: `docs/migrations/deins-2026-07-31/rollback.md`

**Interfaces:**
- Produces the final evidence that one Cortex and one runtime are active.

- [ ] **Step 1: Prove there is one active Cortex**

Verify Buzz default/configured path, filesystem watcher path, operational docs,
and compatibility links all resolve to `/Users/lucrobuste/Deins/cortex`.
Verify the sync service is absent.

- [ ] **Step 2: Validate Cortex behavior in Buzz**

Exercise import, search, navigation, Brain/Sub-Brain composition, 2D graph, 3D
graph, local editing, filesystem watching, and reload. Record counts and test
results, not private content.

- [ ] **Step 3: Run repository quality gates**

Run focused desktop tests, Tauri Cortex tests, typecheck, Biome checks, and the
largest relevant non-destructive Buzz gate that fits the environment. Capture
exact commands and results.

- [ ] **Step 4: Re-run source-coverage assertions**

Using preflight inventories and the conflict ledger, prove every source-only
path and every differing candidate is represented either in the canonical
Cortex, the preserved alternates, or an intact legacy repository.

- [ ] **Step 5: Write rollback instructions**

Document how to unload Buzz, restore old compatibility paths, repoint Buzz to a
source Cortex, and reload the old layout without deleting the new layout.

- [ ] **Step 6: Commit final non-secret migration evidence**

```bash
git add docs/migrations/deins-2026-07-31
git commit -s -m "docs: verify Deins filesystem consolidation"
```

- [ ] **Step 7: Stop before cleanup**

Report the final layout, unresolved non-blocking worktree issues, disk usage,
and observation-period recommendation. Do not delete legacy repositories,
staging alternates, source inventories, compatibility symlinks, or generated
caches without a new explicit user approval.
