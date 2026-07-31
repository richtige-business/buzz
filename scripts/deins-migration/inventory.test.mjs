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

  assert.deepEqual(
    entries.map((entry) => entry.path),
    [".hidden", "empty.md", "link", "nested", "nested/run.sh"],
  );
  assert.equal(JSON.stringify(entries).includes("credential-value"), false);
  assert.equal(entries.find((entry) => entry.path === "link").type, "symlink");
  assert.equal(entries.find((entry) => entry.path === "nested/run.sh").mode, 0o755);
});

test("can exclude a physical subtree from a knowledge inventory", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "deins-knowledge-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "code", "repo"), { recursive: true });
  await writeFile(path.join(root, "code", "repo", "secret.env"), "preserved elsewhere");
  await mkdir(path.join(root, "brains"));
  await writeFile(path.join(root, "brains", "index.md"), "# Brains\n");

  const entries = await inventoryTree(root, { excludePrefixes: ["code"] });

  assert.deepEqual(
    entries.map((entry) => entry.path),
    ["brains", "brains/index.md"],
  );
});

test("can defer hashing for a physical subtree until transfer verification", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "deins-metadata-inventory-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "code"));
  await writeFile(path.join(root, "code", "large.bin"), "code-bytes");
  await writeFile(path.join(root, "knowledge.md"), "knowledge-bytes");

  const entries = await inventoryTree(root, { metadataOnlyPrefixes: ["code"] });
  const codeEntry = entries.find((entry) => entry.path === "code/large.bin");
  const knowledgeEntry = entries.find((entry) => entry.path === "knowledge.md");

  assert.equal(codeEntry.sha256, undefined);
  assert.equal(codeEntry.verification, "deferred-to-transfer");
  assert.equal(typeof knowledgeEntry.sha256, "string");
});
