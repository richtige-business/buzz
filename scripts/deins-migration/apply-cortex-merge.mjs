import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  chmod,
  mkdir,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { mergeCandidate } from "./merge-cortex.mjs";

const sha256 = (content) =>
  createHash("sha256").update(content).digest("hex");

export function safeJoin(root, relativePath) {
  if (
    !relativePath ||
    path.posix.isAbsolute(relativePath) ||
    relativePath.split("/").includes("..")
  ) {
    throw new Error(`unsafe relative path: ${relativePath}`);
  }
  const absolute = path.resolve(root, ...relativePath.split("/"));
  const resolvedRoot = path.resolve(root);
  if (!absolute.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`path escaped root: ${relativePath}`);
  }
  return absolute;
}

function gitShow(repository, objectPath) {
  return new Promise((resolve, reject) => {
    const child = spawn("git", ["-C", repository, "show", `HEAD:${objectPath}`], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(Buffer.concat(stdout));
      else if (code === 128) resolve(null);
      else {
        reject(
          new Error(
            `git show failed with exit code ${code}: ${Buffer.concat(stderr).toString("utf8")}`,
          ),
        );
      }
    });
  });
}

function entryMap(inventory) {
  return new Map(inventory.map((entry) => [entry.path, entry]));
}

async function loadVerifiedCandidate(root, relativePath, expected) {
  if (!expected || expected.type !== "file" || !expected.sha256) {
    throw new Error(`missing hashed file inventory entry: ${relativePath}`);
  }
  const absolute = safeJoin(root, relativePath);
  const content = await readFile(absolute);
  const actualHash = sha256(content);
  if (actualHash !== expected.sha256) {
    throw new Error(
      `source changed after inventory: ${relativePath} (${actualHash} != ${expected.sha256})`,
    );
  }
  return { absolute, content, mode: expected.mode };
}

/** Apply only verified, non-conflicting results to a disposable staging tree. */
export async function applyCortexMerge({
  comparison,
  primaryInventory,
  secondaryInventory,
  primaryRoot,
  secondaryRoot,
  baseRepository,
  stagingRoot,
  conflictRoot,
  ledgerPath,
  onProgress = () => {},
}) {
  const primaryEntries = entryMap(primaryInventory);
  const secondaryEntries = entryMap(secondaryInventory);
  const candidates = [];

  // Verify every source before the first staging write. This prevents a partial
  // merge if either source changed after the preflight snapshot.
  for (const relativePath of comparison.different) {
    const primary = await loadVerifiedCandidate(
      primaryRoot,
      relativePath,
      primaryEntries.get(relativePath),
    );
    const secondary = await loadVerifiedCandidate(
      secondaryRoot,
      relativePath,
      secondaryEntries.get(relativePath),
    );
    const base = await gitShow(baseRepository, `cortex/${relativePath}`);
    candidates.push({ relativePath, primary, secondary, base });
    onProgress({
      phase: "verify",
      completed: candidates.length,
      total: comparison.different.length,
      path: relativePath,
    });
  }

  // Compute every classification before the first write. A merge-tool error
  // therefore leaves the staging tree untouched.
  const prepared = [];
  for (const candidate of candidates) {
    const { relativePath, primary, secondary, base } = candidate;
    const result = await mergeCandidate({
      primary: primary.content,
      base,
      secondary: secondary.content,
      markdown: relativePath.toLowerCase().endsWith(".md"),
    });
    const record = {
      path: relativePath,
      classification: result.classification,
      primarySha256: sha256(primary.content),
      baseSha256: base ? sha256(base) : null,
      secondarySha256: sha256(secondary.content),
      resultSha256: result.content ? sha256(result.content) : null,
    };

    if (!result.content) record.conflictArtifact = relativePath;
    prepared.push({ candidate, result, record });
    onProgress({
      phase: "classify",
      completed: prepared.length,
      total: candidates.length,
      path: relativePath,
    });
  }

  const ledger = [];
  for (const preparedEntry of prepared) {
    const { candidate, result, record } = preparedEntry;
    const { relativePath, primary, secondary } = candidate;
    if (result.content) {
      const destination = safeJoin(stagingRoot, relativePath);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, result.content);
      if (result.classification === "secondary-only-change") {
        await chmod(destination, secondary.mode);
      } else {
        await chmod(destination, primary.mode);
      }
    } else {
      const conflictPath = safeJoin(conflictRoot, relativePath);
      await mkdir(path.dirname(conflictPath), { recursive: true });
      await writeFile(conflictPath, result.conflict, { flag: "wx" });
    }
    ledger.push(record);
    onProgress({
      phase: "merge",
      completed: ledger.length,
      total: candidates.length,
      path: relativePath,
    });
  }

  await mkdir(path.dirname(ledgerPath), { recursive: true });
  await writeFile(ledgerPath, `${JSON.stringify(ledger, null, 2)}\n`, {
    flag: "wx",
  });
  return ledger;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [
    comparisonPath,
    primaryInventoryPath,
    secondaryInventoryPath,
    primaryRoot,
    secondaryRoot,
    baseRepository,
    stagingRoot,
    conflictRoot,
    ledgerPath,
  ] = process.argv.slice(2);
  if (!ledgerPath) {
    throw new Error(
      "usage: apply-cortex-merge.mjs <comparison.json> <primary-inventory.json> <secondary-inventory.json> <primary-root> <secondary-root> <base-repository> <staging-root> <conflict-root> <ledger.json>",
    );
  }
  const [comparison, primaryInventory, secondaryInventory] = await Promise.all([
    readFile(comparisonPath, "utf8").then(JSON.parse),
    readFile(primaryInventoryPath, "utf8").then(JSON.parse),
    readFile(secondaryInventoryPath, "utf8").then(JSON.parse),
  ]);
  const stagingStat = await stat(stagingRoot);
  if (!stagingStat.isDirectory()) throw new Error("staging root is not a directory");

  const ledger = await applyCortexMerge({
    comparison,
    primaryInventory,
    secondaryInventory,
    primaryRoot,
    secondaryRoot,
    baseRepository,
    stagingRoot,
    conflictRoot,
    ledgerPath,
    onProgress: ({ phase, completed, total, path: relativePath }) => {
      if (completed === total || completed % 10 === 0) {
        process.stderr.write(
          `${phase}: ${completed}/${total} (${relativePath})\n`,
        );
      }
    },
  });
  const counts = Object.fromEntries(
    [...new Set(ledger.map((entry) => entry.classification))]
      .sort()
      .map((classification) => [
        classification,
        ledger.filter((entry) => entry.classification === classification).length,
      ]),
  );
  process.stdout.write(`${JSON.stringify(counts)}\n`);
}
