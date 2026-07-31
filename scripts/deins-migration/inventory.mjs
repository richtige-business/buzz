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

function comparePaths(left, right) {
  if (left.path < right.path) return -1;
  if (left.path > right.path) return 1;
  return 0;
}

/**
 * Build a deterministic, content-free metadata inventory for one filesystem tree.
 * Symlinks are recorded but never followed.
 */
function normalizePrefixes(prefixes, label) {
  return prefixes.map((prefix) => {
    const normalized = prefix.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
    if (!normalized || normalized.split("/").includes("..")) {
      throw new Error(`unsafe ${label} prefix: ${prefix}`);
    }
    return normalized;
  });
}

function isWithin(relative, prefixes) {
  return prefixes.some(
    (prefix) => relative === prefix || relative.startsWith(`${prefix}/`),
  );
}

export async function inventoryTree(
  root,
  { excludePrefixes = [], metadataOnlyPrefixes = [] } = {},
) {
  const entries = [];
  const excluded = normalizePrefixes(excludePrefixes, "exclude");
  const metadataOnly = normalizePrefixes(metadataOnlyPrefixes, "metadata-only");

  const isExcluded = (relative) => isWithin(relative, excluded);

  async function walk(relativeDirectory) {
    const absoluteDirectory = path.join(root, relativeDirectory);
    const names = (await readdir(absoluteDirectory)).sort();
    for (const name of names) {
      const relativeNative = path.join(relativeDirectory, name);
      const relative = relativeNative.split(path.sep).join("/");
      if (isExcluded(relative)) continue;
      const absolute = path.join(root, relativeNative);
      const stat = await lstat(absolute);
      const common = { path: relative, mode: stat.mode & 0o7777 };

      if (stat.isSymbolicLink()) {
        entries.push({
          ...common,
          type: "symlink",
          size: stat.size,
          target: await readlink(absolute),
        });
      } else if (stat.isDirectory()) {
        entries.push({ ...common, type: "directory", size: 0 });
        await walk(relativeNative);
      } else if (stat.isFile()) {
        if (isWithin(relative, metadataOnly)) {
          entries.push({
            ...common,
            type: "file",
            size: stat.size,
            verification: "deferred-to-transfer",
          });
        } else {
          entries.push({
            ...common,
            type: "file",
            size: stat.size,
            sha256: await hashFile(absolute),
          });
        }
      } else {
        entries.push({ ...common, type: "other", size: stat.size });
      }
    }
  }

  await walk("");
  return entries.sort(comparePaths);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [root, output, ...options] = process.argv.slice(2);
  if (!root || !output) {
    throw new Error(
      "usage: inventory.mjs <root> <output.json> [--exclude-prefix=<path>] [--metadata-only-prefix=<path>]",
    );
  }
  const excludePrefixes = [];
  const metadataOnlyPrefixes = [];
  for (const option of options) {
    if (option.startsWith("--exclude-prefix=")) {
      excludePrefixes.push(option.slice("--exclude-prefix=".length));
    } else if (option.startsWith("--metadata-only-prefix=")) {
      metadataOnlyPrefixes.push(option.slice("--metadata-only-prefix=".length));
    } else throw new Error(`unknown option: ${option}`);
  }
  const inventory = await inventoryTree(root, {
    excludePrefixes,
    metadataOnlyPrefixes,
  });
  await writeFile(output, `${JSON.stringify(inventory, null, 2)}\n`, {
    flag: "wx",
  });
}
