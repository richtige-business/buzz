import { useCallback, useEffect, useReducer, useRef } from "react";

import type {
  CortexDelta,
  DocId,
  FolderId,
  TreeEntry,
  VaultStatus,
} from "../ipc/types";
import { type VaultClient, vaultClient } from "../ipc/vaultClient";
import { getCortexIgnores, getCortexVaultPath } from "../lib/cortexSettings";
import { applyDelta, type CortexState } from "./applyDelta";
import { createDocCache, putDoc } from "./docStore";
import {
  collapseFolder,
  createTreeState,
  expandFolder,
  setChildren,
} from "./treeStore";
import {
  closeTab as closeTabIn,
  createWorkspaceState,
  focusTab as focusTabIn,
  openDoc,
  type PaneId,
  type PaneView,
  setPaneView,
  splitPane,
  toggleContextPanel,
} from "./workspaceStore";

export type SessionStatus = "loading" | "ready" | "error" | "empty";

export type Session = {
  state: CortexState;
  status: SessionStatus;
  message: string | null;
  watching: boolean;
  indexing: boolean;
  /** Documents whose tab closed because the file disappeared. */
  closedTabs: DocId[];
};

export type SessionAction =
  | { type: "status"; status: VaultStatus }
  | { type: "error"; message: string }
  | { type: "delta"; delta: CortexDelta }
  | { type: "children"; folderId: FolderId | null; entries: TreeEntry[] }
  | { type: "content"; docId: DocId; content: string }
  | { type: "expand"; folderId: FolderId }
  | { type: "collapse"; folderId: FolderId }
  | { type: "open"; docId: DocId }
  | { type: "focus"; docId: DocId }
  | { type: "close"; docId: DocId }
  | { type: "split"; orientation: "vertical" | "horizontal" }
  | { type: "toggleContext" }
  | { type: "view"; paneId: PaneId; view: PaneView };

export function createInitialSession(): Session {
  return {
    state: {
      tree: createTreeState(),
      workspace: createWorkspaceState(),
      docs: createDocCache(32),
    },
    status: "loading",
    message: null,
    watching: true,
    indexing: false,
    closedTabs: [],
  };
}

export function reduceSession(
  session: Session,
  action: SessionAction,
): Session {
  switch (action.type) {
    case "status":
      return {
        ...session,
        status:
          action.status.docCount === 0 && !action.status.indexing
            ? "empty"
            : "ready",
        indexing: action.status.indexing,
        message: null,
      };
    case "error":
      return { ...session, status: "error", message: action.message };
    case "delta": {
      const merged = applyDelta(session.state, action.delta);
      const state =
        merged.tree === session.state.tree &&
        merged.workspace === session.state.workspace &&
        merged.docs === session.state.docs
          ? session.state
          : {
              tree: merged.tree,
              workspace: merged.workspace,
              docs: merged.docs,
            };
      return {
        ...session,
        state,
        watching: action.delta.watching,
        indexing: action.delta.indexing,
        closedTabs: merged.closedTabs,
      };
    }
    case "children":
      return {
        ...session,
        state: {
          ...session.state,
          tree: setChildren(
            session.state.tree,
            action.folderId,
            action.entries,
          ),
        },
      };
    case "content":
      return {
        ...session,
        state: {
          ...session.state,
          docs: putDoc(session.state.docs, action.docId, action.content),
        },
      };
    case "expand":
      return {
        ...session,
        state: {
          ...session.state,
          tree: expandFolder(session.state.tree, action.folderId),
        },
      };
    case "collapse":
      return {
        ...session,
        state: {
          ...session.state,
          tree: collapseFolder(session.state.tree, action.folderId),
        },
      };
    case "open":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: openDoc(session.state.workspace, action.docId),
        },
      };
    case "focus":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: focusTabIn(session.state.workspace, action.docId),
        },
      };
    case "close":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: closeTabIn(session.state.workspace, action.docId),
        },
      };
    case "split":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: splitPane(session.state.workspace, action.orientation),
        },
      };
    case "toggleContext":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: toggleContextPanel(session.state.workspace),
        },
      };
    case "view":
      return {
        ...session,
        state: {
          ...session.state,
          workspace: setPaneView(
            session.state.workspace,
            action.paneId,
            action.view,
          ),
        },
      };
    default:
      return session;
  }
}

/**
 * Own the vault lifecycle: open, subscribe to deltas, fetch on demand, close.
 *
 * Fetches are driven by what the tree says it needs (`pendingFolders`) and by
 * which tabs are active — never by walking the corpus.
 */
export function useVaultSession(client: VaultClient = vaultClient) {
  const [session, dispatch] = useReducer(
    reduceSession,
    undefined,
    createInitialSession,
  );
  const inFlight = useRef(new Set<string>());

  useEffect(() => {
    const path = getCortexVaultPath();
    if (!path) {
      dispatch({ type: "error", message: "No Cortex vault configured." });
      return;
    }
    let disposed = false;
    let stopDelta: (() => void) | undefined;

    void (async () => {
      try {
        const status = await client.openVault(path, getCortexIgnores());
        if (disposed) return;
        dispatch({ type: "status", status });
        const entries = await client.tree(null);
        if (disposed) return;
        dispatch({ type: "children", folderId: null, entries });
        stopDelta = await client.onDelta((delta) =>
          dispatch({ type: "delta", delta }),
        );
        if (disposed) stopDelta();
      } catch (error) {
        if (!disposed) {
          dispatch({
            type: "error",
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();

    return () => {
      disposed = true;
      stopDelta?.();
      void client.closeVault();
    };
  }, [client]);

  // Fetch the children of any folder that is expanded-but-unloaded or stale.
  const { tree, workspace, docs } = session.state;
  useEffect(() => {
    const wanted: (FolderId | null)[] = [
      ...tree.pendingFolders,
      ...[...tree.expanded].filter((id) => !tree.childrenByFolder.has(id)),
    ];
    for (const folderId of wanted) {
      const key = `tree:${folderId}`;
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      void client
        .tree(folderId)
        .then((entries) => dispatch({ type: "children", folderId, entries }))
        .catch(() => {})
        .finally(() => inFlight.current.delete(key));
    }
  }, [tree, client]);

  // Fetch the content of every active tab that is not cached.
  useEffect(() => {
    for (const paneId of workspace.paneOrder) {
      const docId = workspace.panes[paneId]?.activeTab;
      if (docId == null || docs.entries.has(docId)) continue;
      const key = `doc:${docId}`;
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      void client
        .docContent(docId)
        .then((content) => dispatch({ type: "content", docId, content }))
        .catch(() => {})
        .finally(() => inFlight.current.delete(key));
    }
  }, [workspace, docs, client]);

  return {
    ...session,
    expand: useCallback(
      (folderId: FolderId) => dispatch({ type: "expand", folderId }),
      [],
    ),
    collapse: useCallback(
      (folderId: FolderId) => dispatch({ type: "collapse", folderId }),
      [],
    ),
    open: useCallback((docId: DocId) => dispatch({ type: "open", docId }), []),
    focusTab: useCallback(
      (docId: DocId) => dispatch({ type: "focus", docId }),
      [],
    ),
    closeTab: useCallback(
      (docId: DocId) => dispatch({ type: "close", docId }),
      [],
    ),
    split: useCallback(
      (orientation: "vertical" | "horizontal") =>
        dispatch({ type: "split", orientation }),
      [],
    ),
    toggleContext: useCallback(() => dispatch({ type: "toggleContext" }), []),
    setView: useCallback(
      (paneId: PaneId, view: PaneView) =>
        dispatch({ type: "view", paneId, view }),
      [],
    ),
  };
}
