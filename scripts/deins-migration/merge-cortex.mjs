import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

function runMergeFile(primaryPath, basePath, secondaryPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "git",
      [
        "merge-file",
        "-p",
        "-L",
        "current",
        "-L",
        "base",
        "-L",
        "agent-workspace",
        primaryPath,
        basePath,
        secondaryPath,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const stdout = [];
    const stderr = [];

    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        code,
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr),
      });
    });
  });
}

function explicitConflict(primary, secondary) {
  return Buffer.concat([
    Buffer.from("<<<<<<< current\n"),
    primary,
    Buffer.from("=======\n"),
    secondary,
    Buffer.from(">>>>>>> agent-workspace\n"),
  ]);
}

/**
 * Classify and, where safe, merge two Cortex file candidates.
 *
 * The function never mutates its inputs or writes to either source tree.
 */
export async function mergeCandidate({ primary, base, secondary, markdown }) {
  if (primary.equals(secondary)) {
    return { classification: "metadata-only", content: primary, conflict: null };
  }

  if (base && secondary.equals(base)) {
    return {
      classification: "primary-only-change",
      content: primary,
      conflict: null,
    };
  }

  if (base && primary.equals(base)) {
    return {
      classification: "secondary-only-change",
      content: secondary,
      conflict: null,
    };
  }

  if (!base || !markdown) {
    return {
      classification: "semantic-conflict",
      content: null,
      conflict: explicitConflict(primary, secondary),
    };
  }

  const temporaryDirectory = await mkdtemp(join(tmpdir(), "deins-cortex-merge-"));
  try {
    const primaryPath = join(temporaryDirectory, "primary");
    const basePath = join(temporaryDirectory, "base");
    const secondaryPath = join(temporaryDirectory, "secondary");
    await Promise.all([
      writeFile(primaryPath, primary),
      writeFile(basePath, base),
      writeFile(secondaryPath, secondary),
    ]);

    const result = await runMergeFile(primaryPath, basePath, secondaryPath);
    if (result.code === 0) {
      return {
        classification: "independent-additive-changes",
        content: result.stdout,
        conflict: null,
      };
    }
    // git merge-file returns the number of conflict regions (capped at 127),
    // not merely a boolean conflict status.
    if (Number.isInteger(result.code) && result.code > 0) {
      return {
        classification: "semantic-conflict",
        content: null,
        conflict: result.stdout,
      };
    }

    throw new Error(
      `git merge-file failed with exit code ${result.code}: ${result.stderr.toString("utf8")}`,
    );
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
}
