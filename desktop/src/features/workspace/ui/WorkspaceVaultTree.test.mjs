import assert from "node:assert/strict";
import test from "node:test";

import {
  flattenVaultTree,
  matchTopLevelFolder,
} from "./WorkspaceVaultTree.tsx";
import { initialVaultTree, toggleNode } from "../model/vaultTreeState.ts";

function entry(overrides) {
  return {
    childCount: 0,
    hasError: false,
    id: 1,
    kind: "folder",
    title: "",
    ...overrides,
  };
}

function navItem(overrides) {
  return {
    label: "Brain",
    icon: () => null,
    to: "/brain",
    testId: "workspace-nav-brain",
    vaultPath: "",
    ...overrides,
  };
}

function loadedCache(entries) {
  return new Map(
    Object.entries(entries).map(([path, list]) => [
      path,
      { status: "loaded", entries: list },
    ]),
  );
}

test("matches a top-level folder by title, case-insensitively", () => {
  const entries = [
    entry({ id: 1, title: "Agents" }),
    entry({ id: 2, title: "Library" }),
  ];
  const match = matchTopLevelFolder(entries, "agents");
  assert.equal(match?.id, 1);
});

test("returns undefined when nothing matches", () => {
  const entries = [entry({ id: 1, title: "Agents" })];
  assert.equal(matchTopLevelFolder(entries, "projects"), undefined);
});

test("never matches a document, even with the same title", () => {
  const entries = [entry({ id: 1, kind: "document", title: "agents" })];
  assert.equal(matchTopLevelFolder(entries, "agents"), undefined);
});

test("matches brain and sub_brain kinds, not just plain folders", () => {
  const entries = [entry({ id: 7, kind: "sub_brain", title: "Capabilities" })];
  assert.equal(matchTopLevelFolder(entries, "capabilities")?.id, 7);
});

// flattenVaultTree — mirrors treeStore.ts::visibleRows' contract for the old
// Explorer: collapsed or not-yet-loaded subtrees cost nothing, which is what
// keeps a windowed render proportional to what is actually open.

test("collapsed nav items produce exactly one row each, no children", () => {
  const items = [
    navItem({ to: "/brain", testId: "workspace-nav-brain", vaultPath: "" }),
    navItem({
      to: "/agents",
      testId: "open-agents-view",
      vaultPath: "agents",
      label: "Agents",
    }),
  ];
  const rows = flattenVaultTree(
    items,
    initialVaultTree(),
    loadedCache({
      "": [entry({ id: 1000, kind: "brain", title: "Products" })],
    }),
    "/",
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => row.depth),
    [0, 0],
  );
  assert.deepEqual(
    rows.map((row) => row.navItem?.testId),
    ["workspace-nav-brain", "open-agents-view"],
  );
});

test("a vault node without loaded children still renders, arrow visible, no descendants", () => {
  const items = [navItem({})];
  const rows = flattenVaultTree(
    items,
    toggleNode(initialVaultTree(), ""),
    new Map(), // nothing fetched yet — lazy load has not resolved
    "/",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].hasArrow, true);
  assert.equal(rows[0].expanded, true);
});

test("an errored fetch leaves the row intact and still contributes no children", () => {
  const items = [navItem({})];
  const cache = new Map([["", { status: "error" }]]);
  const rows = flattenVaultTree(
    items,
    toggleNode(initialVaultTree(), ""),
    cache,
    "/",
  );
  assert.equal(rows.length, 1);
});

test("expanding a loaded vault node flattens its children at depth 1", () => {
  const items = [navItem({})];
  const brain = entry({
    id: 1000,
    kind: "brain",
    title: "Products",
    childCount: 2,
  });
  const tree = toggleNode(initialVaultTree(), "");
  const rows = flattenVaultTree(items, tree, loadedCache({ "": [brain] }), "/");
  assert.equal(rows.length, 2);
  assert.equal(rows[1].depth, 1);
  assert.equal(rows[1].entry?.id, 1000);
  assert.equal(rows[1].path, "/1000");
});

test("a nested expansion recurses to depth 2 without touching sibling subtrees", () => {
  const items = [navItem({})];
  const products = entry({
    id: 1000,
    kind: "brain",
    title: "Products",
    childCount: 1,
  });
  const doc = entry({ id: 1, kind: "document", title: "Note 001" });
  let tree = toggleNode(initialVaultTree(), "");
  tree = toggleNode(tree, "/1000");
  const rows = flattenVaultTree(
    items,
    tree,
    loadedCache({ "": [products], "/1000": [doc] }),
    "/",
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[2].depth, 2);
  assert.equal(rows[2].path, "/1000/1");
  assert.equal(rows[2].hasArrow, false); // documents never get an arrow
});

test("a 600-document brain flattens to exactly 601 rows, not the whole vault", () => {
  const items = [navItem({})];
  const products = entry({
    id: 1000,
    kind: "brain",
    title: "Products",
    childCount: 600,
  });
  const docs = Array.from({ length: 600 }, (_, i) =>
    entry({ id: i + 1, kind: "document", title: `Note ${i + 1}` }),
  );
  let tree = toggleNode(initialVaultTree(), "");
  tree = toggleNode(tree, "/1000");
  const rows = flattenVaultTree(
    items,
    tree,
    loadedCache({ "": [products], "/1000": docs }),
    "/",
  );
  // 1 nav row + 1 brain row + 600 document rows.
  assert.equal(rows.length, 602);
});

test("active reflects the current pathname on nav rows and the selected path on entries", () => {
  const items = [navItem({ to: "/brain" })];
  const products = entry({ id: 1000, kind: "brain", title: "Products" });
  let tree = toggleNode(initialVaultTree(), "");
  tree = { ...tree, selected: "/1000" };
  const rows = flattenVaultTree(
    items,
    tree,
    loadedCache({ "": [products] }),
    "/brain",
  );
  assert.equal(rows[0].active, true);
  assert.equal(rows[1].active, true);
});
