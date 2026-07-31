import assert from "node:assert/strict";
import test from "node:test";

import { validateRecords } from "./repository-registry.mjs";

const record = (overrides = {}) => ({
  id: "repo-example",
  name: "Example",
  status: "active",
  codeRoot: "/Users/lucrobuste/Code",
  relativePath: "example",
  remote: null,
  ...overrides,
});

test("accepts unique repository records with safe relative paths", () => {
  assert.deepEqual(validateRecords([record()]), [record()]);
});

test("rejects duplicate ids, absolute paths, and traversal", () => {
  assert.throws(() => validateRecords([record(), record()]), /duplicate/);
  assert.throws(
    () => validateRecords([record({ relativePath: "/tmp/repo" })]),
    /relative/,
  );
  assert.throws(
    () => validateRecords([record({ relativePath: "../repo" })]),
    /unsafe/,
  );
});
