import assert from "node:assert/strict";
import test from "node:test";

import {
  initialVaultTree,
  revealNode,
  selectNode,
  toggleNode,
} from "./vaultTreeState.ts";

test("nodes start collapsed", () => {
  assert.equal(initialVaultTree().expanded.size, 0);
});

test("toggling is symmetric", () => {
  const open = toggleNode(initialVaultTree(), "library");
  assert.equal(open.expanded.has("library"), true);
  assert.equal(toggleNode(open, "library").expanded.has("library"), false);
});

test("selecting a node does not expand it", () => {
  // The label opens the destination; only the arrow expands. Conflating the
  // two is what makes a two-target row feel unpredictable.
  const next = selectNode(initialVaultTree(), "library");
  assert.equal(next.selected, "library");
  assert.equal(next.expanded.has("library"), false);
});

test("revealing a deep node expands every ancestor but not the node itself", () => {
  const next = revealNode(
    initialVaultTree(),
    "brains/products-brain/agent-workspace-brain/deins-on-buzz.md",
  );
  assert.equal(next.expanded.has("brains"), true);
  assert.equal(next.expanded.has("brains/products-brain"), true);
  assert.equal(
    next.expanded.has("brains/products-brain/agent-workspace-brain"),
    true,
  );
  assert.equal(
    next.expanded.has(
      "brains/products-brain/agent-workspace-brain/deins-on-buzz.md",
    ),
    false,
  );
  assert.equal(
    next.selected,
    "brains/products-brain/agent-workspace-brain/deins-on-buzz.md",
  );
});

test("state updates are immutable", () => {
  const base = initialVaultTree();
  assert.notEqual(toggleNode(base, "agents"), base);
  assert.equal(base.expanded.size, 0);
});
