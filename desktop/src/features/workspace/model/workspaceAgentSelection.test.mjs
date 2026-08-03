import assert from "node:assert/strict";
import test from "node:test";

import { createdAgentSelectionId } from "./workspaceAgentSelection.ts";

test("selects a successfully spawned managed agent by pubkey", () => {
  assert.equal(
    createdAgentSelectionId({
      agent: { pubkey: "agent-pubkey" },
      spawnError: null,
    }),
    "agent-pubkey",
  );
});

test("does not select an agent whose initial spawn failed", () => {
  assert.equal(
    createdAgentSelectionId({
      agent: { pubkey: "agent-pubkey" },
      spawnError: "runtime unavailable",
    }),
    null,
  );
  assert.equal(createdAgentSelectionId(null), null);
});
