import assert from "node:assert/strict";
import test from "node:test";

import { compareInventories } from "./compare-cortex.mjs";

const file = (path, sha256) => ({
  path,
  type: "file",
  mode: 0o644,
  size: 1,
  sha256,
});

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
