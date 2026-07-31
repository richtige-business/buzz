import assert from "node:assert/strict";
import test from "node:test";

import { DEFAULT_CORTEX_PATH, getCortexPath } from "./cortexPath.ts";

test("defaults the local Brain source to the canonical Deins Cortex", () => {
  assert.equal(DEFAULT_CORTEX_PATH, "/Users/lucrobuste/Desktop/Deins/cortex");
  assert.equal(getCortexPath(), "/Users/lucrobuste/Desktop/Deins/cortex");
});
