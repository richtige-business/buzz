import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

function equalEntry(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** Classify two metadata inventories without reading or exposing file contents. */
export function compareInventories(primary, secondary) {
  const primaryByPath = new Map(primary.map((entry) => [entry.path, entry]));
  const secondaryByPath = new Map(secondary.map((entry) => [entry.path, entry]));
  const allPaths = [
    ...new Set([...primaryByPath.keys(), ...secondaryByPath.keys()]),
  ].sort();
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
    else if (equalEntry(primaryEntry, secondaryEntry)) {
      comparison.identical.push(relativePath);
    } else comparison.different.push(relativePath);
  }

  return comparison;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [primaryPath, secondaryPath, output] = process.argv.slice(2);
  if (!primaryPath || !secondaryPath || !output) {
    throw new Error(
      "usage: compare-cortex.mjs <primary.json> <secondary.json> <output.json>",
    );
  }
  const primary = JSON.parse(await readFile(primaryPath, "utf8"));
  const secondary = JSON.parse(await readFile(secondaryPath, "utf8"));
  const comparison = compareInventories(primary, secondary);
  await writeFile(output, `${JSON.stringify(comparison, null, 2)}\n`, {
    flag: "wx",
  });
}
