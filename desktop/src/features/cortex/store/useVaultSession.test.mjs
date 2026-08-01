import assert from "node:assert/strict";
import test from "node:test";

import { createDocCache } from "./docStore.ts";
import { createTreeState } from "./treeStore.ts";
import { createInitialSession, reduceSession } from "./useVaultSession.ts";
import { createWorkspaceState } from "./workspaceStore.ts";

const brain = {
  id: 1,
  kind: "brain",
  title: "Vision",
  childCount: 1,
  hasError: false,
};
const note = {
  id: 9,
  kind: "document",
  title: "One",
  childCount: 0,
  hasError: false,
};

test("a vault with documents becomes ready", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 622, indexing: true, rebuilt: false },
  });
  assert.equal(session.status, "ready");
  assert.equal(session.indexing, true);
});

test("an empty vault reports empty rather than an endless spinner", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 0, indexing: false, rebuilt: true },
  });
  assert.equal(session.status, "empty");
});

test("an open failure surfaces the message instead of hanging", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "error",
    message: "cortex vault not found: /nope",
  });
  assert.equal(session.status, "error");
  assert.match(session.message, /not found/);
});

test("a dead watcher flips watching to false without changing status", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "status",
    status: { docCount: 3, indexing: false, rebuilt: false },
  });
  session = reduceSession(session, {
    type: "delta",
    delta: {
      changedDocs: [],
      removedDocs: [],
      indexing: false,
      watching: false,
    },
  });
  assert.equal(session.watching, false);
  assert.equal(session.status, "ready");
});

test("children land in the tree and clear the pending flag", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "children",
    folderId: null,
    entries: [brain],
  });
  session = reduceSession(session, { type: "expand", folderId: 1 });
  session = reduceSession(session, {
    type: "children",
    folderId: 1,
    entries: [note],
  });

  assert.equal(session.state.tree.pendingFolders.length, 0);
  assert.equal(session.state.tree.childrenByFolder.get(1).length, 1);
});

test("opening a document adds a tab and focuses it", () => {
  let session = createInitialSession();
  session = reduceSession(session, { type: "open", docId: 9 });
  const pane =
    session.state.workspace.panes[session.state.workspace.focusedPaneId];
  assert.deepEqual(pane.tabs, [9]);
  assert.equal(pane.activeTab, 9);
});

test("a delta for an open document evicts its content so the pane reloads", () => {
  let session = createInitialSession();
  session = reduceSession(session, {
    type: "children",
    folderId: null,
    entries: [brain],
  });
  session = reduceSession(session, { type: "expand", folderId: 1 });
  session = reduceSession(session, {
    type: "children",
    folderId: 1,
    entries: [note],
  });
  session = reduceSession(session, { type: "open", docId: 9 });
  session = reduceSession(session, {
    type: "content",
    docId: 9,
    content: "old",
  });
  session = reduceSession(session, {
    type: "delta",
    delta: {
      changedDocs: [9],
      removedDocs: [],
      indexing: false,
      watching: true,
    },
  });

  assert.equal(session.state.docs.entries.has(9), false);
  assert.deepEqual(session.state.tree.pendingFolders, [1]);
});

test("an idle delta does not replace the state object", () => {
  let session = createInitialSession();
  const before = session.state;
  session = reduceSession(session, {
    type: "delta",
    delta: { changedDocs: [], removedDocs: [], indexing: true, watching: true },
  });
  assert.equal(session.state, before, "an idle delta must not cause a render");
});

test("the initial session starts from empty stores", () => {
  const session = createInitialSession();
  assert.deepEqual(session.state.tree, createTreeState());
  assert.deepEqual(session.state.workspace, createWorkspaceState());
  assert.deepEqual(session.state.docs, createDocCache(32));
});
