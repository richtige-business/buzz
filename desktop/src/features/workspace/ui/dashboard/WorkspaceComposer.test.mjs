import assert from "node:assert/strict";
import test from "node:test";

import { shouldClearComposer } from "./WorkspaceComposer.tsx";

test("composer retains a prompt when its controller rejects submission", () => {
  assert.equal(shouldClearComposer(false), false);
  assert.equal(shouldClearComposer(true), true);
  assert.equal(shouldClearComposer(undefined), true);
});
