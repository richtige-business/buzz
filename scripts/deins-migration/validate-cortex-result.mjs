import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

function byPath(entries) {
  return new Map(entries.map((entry) => [entry.path, entry]));
}

function assertEntry(actual, expected, label, errors) {
  if (!actual) {
    errors.push(`${label}: missing`);
    return;
  }
  if (actual.type !== expected.type) {
    errors.push(`${label}: type ${actual.type} != ${expected.type}`);
  } else if (expected.type === "file" && actual.sha256 !== expected.sha256) {
    errors.push(`${label}: content hash mismatch`);
  } else if (
    expected.type === "symlink" &&
    actual.target !== expected.target
  ) {
    errors.push(`${label}: symlink target mismatch`);
  }
}

export function validateCortexResult({
  comparison,
  primaryInventory,
  secondaryInventory,
  resultInventory,
  ledger,
}) {
  const primary = byPath(primaryInventory);
  const secondary = byPath(secondaryInventory);
  const result = byPath(resultInventory);
  const ledgerByPath = byPath(ledger);
  const errors = [];

  for (const entry of primaryInventory) {
    if (entry.type === "directory") continue;
    let expected = entry;
    const merge = ledgerByPath.get(entry.path);
    if (merge?.resultSha256) {
      expected = { ...entry, type: "file", sha256: merge.resultSha256 };
    }
    assertEntry(result.get(entry.path), expected, entry.path, errors);
  }

  for (const relativePath of comparison.onlySecondary) {
    const expected = secondary.get(relativePath);
    if (expected?.type !== "directory") {
      assertEntry(result.get(relativePath), expected, relativePath, errors);
    }
  }

  const archivePrefix =
    "archive/migrations/2026-07-31-agent-workspace-alternates/files";
  for (const relativePath of comparison.different) {
    const expected = secondary.get(relativePath);
    assertEntry(
      result.get(`${archivePrefix}/${relativePath}`),
      expected,
      `archive:${relativePath}`,
      errors,
    );
  }

  if (
    !result.has(
      "archive/migrations/2026-07-31-agent-workspace-alternates/README.md",
    )
  ) {
    errors.push("migration archive README: missing");
  }

  if (errors.length > 0) {
    throw new Error(`Cortex result validation failed:\n${errors.join("\n")}`);
  }
  return {
    primaryEntriesValidated: primary.size,
    secondaryOnlyPathsValidated: comparison.onlySecondary.length,
    alternateCandidatesValidated: comparison.different.length,
    mergeLedgerEntriesValidated: ledger.length,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [comparisonPath, primaryPath, secondaryPath, resultPath, ledgerPath] =
    process.argv.slice(2);
  if (!ledgerPath) {
    throw new Error(
      "usage: validate-cortex-result.mjs <comparison.json> <primary.json> <secondary.json> <result.json> <ledger.json>",
    );
  }
  const [comparison, primaryInventory, secondaryInventory, resultInventory, ledger] =
    await Promise.all(
      [comparisonPath, primaryPath, secondaryPath, resultPath, ledgerPath].map(
        async (input) => JSON.parse(await readFile(input, "utf8")),
      ),
    );
  process.stdout.write(
    `${JSON.stringify(
      validateCortexResult({
        comparison,
        primaryInventory,
        secondaryInventory,
        resultInventory,
        ledger,
      }),
    )}\n`,
  );
}
