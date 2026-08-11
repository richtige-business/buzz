import assert from "node:assert/strict";
import test from "node:test";

import {
  createWorkspaceState,
  setPaneView,
  splitPane,
} from "./workspaceStore.ts";

test("a freshly created pane opens on the document view", () => {
  const state = createWorkspaceState();
  const pane = state.panes[state.focusedPaneId];
  assert.equal(pane.view, "document");
});

test("a pane created by splitting also defaults to the document view", () => {
  let state = createWorkspaceState();
  state = splitPane(state, "vertical");
  const pane = state.panes[state.focusedPaneId];
  assert.equal(pane.view, "document");
});

test("setPaneView changes one pane's view and returns a new workspace", () => {
  const state = createWorkspaceState();
  const paneId = state.focusedPaneId;

  const next = setPaneView(state, paneId, "graph2d");

  assert.notEqual(next, state, "a new workspace object is returned");
  assert.equal(next.panes[paneId].view, "graph2d");
  assert.equal(
    state.panes[paneId].view,
    "document",
    "the original is untouched",
  );
});

test("setPaneView on an unknown pane id returns the workspace unchanged", () => {
  const state = createWorkspaceState();

  const next = setPaneView(state, "pane-does-not-exist", "graph3d");

  assert.equal(next, state, "same reference when the pane id is unknown");
});
