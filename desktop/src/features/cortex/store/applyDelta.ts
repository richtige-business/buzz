import type { CortexDelta, DocId } from "../ipc/types";
import { type DocCache, dropDocs } from "./docStore";
import { folderOfDoc, invalidateFolders, type TreeState } from "./treeStore";
import { closeTab, type WorkspaceState } from "./workspaceStore";

export type CortexState = {
  tree: TreeState;
  workspace: WorkspaceState;
  docs: DocCache;
};

export type DeltaResult = CortexState & {
  /** Tabs closed because their document is gone — the UI reports these. */
  closedTabs: DocId[];
};

/**
 * One delta, one targeted set of invalidations.
 *
 * Object identity is preserved wherever nothing changed, so an idle delta
 * during a background scan cannot trigger a render.
 */
export function applyDelta(
  state: CortexState,
  delta: CortexDelta,
): DeltaResult {
  const touched = [...delta.changedDocs, ...delta.removedDocs];
  if (touched.length === 0) {
    return { ...state, closedTabs: [] };
  }

  const folders = new Set<number>();
  for (const docId of touched) {
    const folderId = folderOfDoc(state.tree, docId);
    if (folderId !== null) folders.add(folderId);
  }
  const tree = invalidateFolders(state.tree, [...folders]);

  let workspace = state.workspace;
  const closedTabs: DocId[] = [];
  for (const docId of delta.removedDocs) {
    const next = closeTab(workspace, docId);
    if (next !== workspace) closedTabs.push(docId);
    workspace = next;
  }

  // Changed documents keep their tab but lose their cached body, so the pane
  // re-reads on next render. Removed documents lose both.
  const docs = dropDocs(state.docs, touched);

  return { tree, workspace, docs, closedTabs };
}
