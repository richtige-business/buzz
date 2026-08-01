import assert from "node:assert/strict";
import test from "node:test";

import { rankByTitle } from "./fuzzy.ts";

const entries = [
  { id: 1, title: "Vision Brain", context: "Cortex" },
  { id: 2, title: "Product Roadmap", context: "Products" },
  { id: 3, title: "Revenue Ops", context: "Sales" },
];

test("an empty query returns everything in the original order", () => {
  assert.deepEqual(
    rankByTitle("", entries).map((e) => e.id),
    [1, 2, 3],
  );
});

test("an earlier match outranks a later one", () => {
  // "Revenue Ops" starts with r, "Product Roadmap" has it at index 1,
  // "Vision Brain" not until index 8.
  assert.deepEqual(
    rankByTitle("r", entries).map((e) => e.id),
    [3, 2, 1],
  );
});

test("subsequence matching finds acronyms", () => {
  assert.deepEqual(
    rankByTitle("prm", entries).map((e) => e.id),
    [2],
  );
});

test("matching is case-insensitive and drops non-matches", () => {
  assert.deepEqual(
    rankByTitle("VISION", entries).map((e) => e.id),
    [1],
  );
});

test("the context is searched too, so a brain name finds its documents", () => {
  assert.deepEqual(
    rankByTitle("sales", entries).map((e) => e.id),
    [3],
  );
});
