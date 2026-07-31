import assert from "node:assert/strict";
import test from "node:test";

import { safeJoin } from "./apply-cortex-merge.mjs";

test("safeJoin accepts a nested Cortex path", () => {
  assert.equal(
    safeJoin("/tmp/cortex", "brains/products/index.md"),
    "/tmp/cortex/brains/products/index.md",
  );
});

test("safeJoin rejects path traversal and absolute paths", () => {
  assert.throws(() => safeJoin("/tmp/cortex", "../secret"), /unsafe/);
  assert.throws(() => safeJoin("/tmp/cortex", "/etc/passwd"), /unsafe/);
});
