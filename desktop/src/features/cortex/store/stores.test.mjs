import assert from "node:assert/strict";
import test from "node:test";

import { applyDelta } from "./applyDelta.ts";
import { createDocCache, dropDocs, getDoc, putDoc } from "./docStore.ts";
import {
  collapseFolder,
  createTreeState,
  expandFolder,
  invalidateFolders,
  setChildren,
  visibleRows,
} from "./treeStore.ts";
import {
  closeTab,
  createWorkspaceState,
  deserializeWorkspace,
  focusTab,
  openDoc,
  serializeWorkspace,
  splitPane,
} from "./workspaceStore.ts";

const brain = {
  id: 1,
  kind: "brain",
  title: "Vision",
  childCount: 2,
  hasError: false,
};
const doc = (id, title) => ({
  id,
  kind: "document",
  title,
  childCount: 0,
  hasError: false,
});

test("the tree flattens only expanded folders", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  assert.deepEqual(
    visibleRows(state).map((r) => [r.entry.title, r.depth]),
    [["Vision", 0]],
  );

  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One"), doc(10, "Two")]);
  assert.deepEqual(
    visibleRows(state).map((r) => [r.entry.title, r.depth]),
    [
      ["Vision", 0],
      ["One", 1],
      ["Two", 1],
    ],
  );

  state = collapseFolder(state, 1);
  assert.equal(visibleRows(state).length, 1);
});

test("collapsing keeps loaded children so re-expanding does not re-query", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One")]);
  state = collapseFolder(state, 1);
  state = expandFolder(state, 1);

  assert.equal(visibleRows(state).length, 2);
  assert.equal(state.pendingFolders.length, 0, "no refetch was requested");
});

test("invalidating a folder marks it for refetch without dropping the tree", () => {
  let state = createTreeState();
  state = setChildren(state, null, [brain]);
  state = expandFolder(state, 1);
  state = setChildren(state, 1, [doc(9, "One")]);

  state = invalidateFolders(state, [1]);
  assert.deepEqual(state.pendingFolders, [1]);
  assert.equal(
    visibleRows(state).length,
    2,
    "stale rows stay visible until the refetch lands",
  );
});

test("opening a document twice focuses the existing tab", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = openDoc(state, 8);
  state = openDoc(state, 7);

  const pane = state.panes[state.focusedPaneId];
  assert.deepEqual(pane.tabs, [7, 8]);
  assert.equal(pane.activeTab, 7);
});

test("closing the active tab focuses its neighbour", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = openDoc(state, 8);
  state = openDoc(state, 9);
  state = focusTab(state, 8);
  state = closeTab(state, 8);

  const pane = state.panes[state.focusedPaneId];
  assert.deepEqual(pane.tabs, [7, 9]);
  assert.equal(pane.activeTab, 9);
});

test("a split creates a second pane and focuses it", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = splitPane(state, "vertical");

  assert.equal(Object.keys(state.panes).length, 2);
  assert.notEqual(state.focusedPaneId, Object.keys(state.panes)[0]);
});

test("the workspace round-trips through serialization", () => {
  let state = createWorkspaceState();
  state = openDoc(state, 7);
  state = splitPane(state, "horizontal");
  state = openDoc(state, 8);

  const restored = deserializeWorkspace(serializeWorkspace(state));
  assert.deepEqual(restored.panes, state.panes);
  assert.equal(restored.focusedPaneId, state.focusedPaneId);
});

test("corrupt persisted workspace state falls back to a fresh workspace", () => {
  const restored = deserializeWorkspace("{not json");
  assert.equal(Object.keys(restored.panes).length, 1);
});

test("the doc cache evicts the least recently used entry", () => {
  let cache = createDocCache(2);
  cache = putDoc(cache, 1, "one");
  cache = putDoc(cache, 2, "two");
  cache = getDoc(cache, 1).cache;
  cache = putDoc(cache, 3, "three");

  assert.equal(getDoc(cache, 1).content, "one", "recently read stays");
  assert.equal(
    getDoc(cache, 2).content,
    null,
    "least recently used was evicted",
  );
  assert.equal(getDoc(cache, 3).content, "three");
});

test("dropDocs removes only the named documents", () => {
  let cache = createDocCache(8);
  cache = putDoc(cache, 1, "one");
  cache = putDoc(cache, 2, "two");
  cache = dropDocs(cache, [1]);

  assert.equal(getDoc(cache, 1).content, null);
  assert.equal(getDoc(cache, 2).content, "two");
});

test("a delta invalidates the folders of changed docs and evicts their content", () => {
  let tree = createTreeState();
  tree = setChildren(tree, null, [brain]);
  tree = expandFolder(tree, 1);
  tree = setChildren(tree, 1, [doc(9, "One")]);

  let workspace = createWorkspaceState();
  workspace = openDoc(workspace, 9);

  let docs = createDocCache(8);
  docs = putDoc(docs, 9, "old content");

  const next = applyDelta(
    { tree, workspace, docs },
    { changedDocs: [9], removedDocs: [], indexing: false, watching: true },
  );

  assert.deepEqual(
    next.tree.pendingFolders,
    [1],
    "the owning folder refetches",
  );
  assert.equal(getDoc(next.docs, 9).content, null, "stale content was evicted");
  assert.deepEqual(next.closedTabs, [], "the tab stays open and reloads");
});

test("a removed document closes its tabs and leaves the rest alone", () => {
  let workspace = createWorkspaceState();
  workspace = openDoc(workspace, 7);
  workspace = openDoc(workspace, 9);

  let tree = createTreeState();
  tree = setChildren(tree, null, [brain]);
  tree = expandFolder(tree, 1);
  tree = setChildren(tree, 1, [doc(9, "One")]);

  const next = applyDelta(
    { tree, workspace, docs: createDocCache(8) },
    { changedDocs: [], removedDocs: [9], indexing: false, watching: true },
  );

  const pane = next.workspace.panes[next.workspace.focusedPaneId];
  assert.deepEqual(pane.tabs, [7]);
  assert.deepEqual(next.closedTabs, [9]);
});

test("an empty delta returns the same object references", () => {
  const state = {
    tree: createTreeState(),
    workspace: createWorkspaceState(),
    docs: createDocCache(8),
  };
  const next = applyDelta(state, {
    changedDocs: [],
    removedDocs: [],
    indexing: true,
    watching: true,
  });

  assert.equal(
    next.tree,
    state.tree,
    "no re-render may be triggered by an idle delta",
  );
  assert.equal(next.workspace, state.workspace);
  assert.equal(next.docs, state.docs);
});
