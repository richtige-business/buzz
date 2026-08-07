import type { DocId } from "../ipc/types";

export type PaneId = string;

/** How a pane's contents are currently rendered. */
export type PaneView = "document" | "graph2d" | "graph3d";

export type Pane = {
  id: PaneId;
  tabs: DocId[];
  activeTab: DocId | null;
  /** How this pane was split off from its predecessor. */
  orientation: "root" | "vertical" | "horizontal";
  /** Which view mode this pane is currently showing. */
  view: PaneView;
};

export type WorkspaceState = {
  panes: Record<PaneId, Pane>;
  paneOrder: PaneId[];
  focusedPaneId: PaneId;
  contextPanelCollapsed: boolean;
};

const ROOT_PANE: PaneId = "pane-0";

export function createWorkspaceState(): WorkspaceState {
  return {
    panes: {
      [ROOT_PANE]: {
        id: ROOT_PANE,
        tabs: [],
        activeTab: null,
        orientation: "root",
        view: "document",
      },
    },
    paneOrder: [ROOT_PANE],
    focusedPaneId: ROOT_PANE,
    contextPanelCollapsed: false,
  };
}

function withPane(state: WorkspaceState, pane: Pane): WorkspaceState {
  return { ...state, panes: { ...state.panes, [pane.id]: pane } };
}

/** Open a document in the focused pane, reusing an existing tab for it. */
export function openDoc(state: WorkspaceState, docId: DocId): WorkspaceState {
  const pane = state.panes[state.focusedPaneId];
  const tabs = pane.tabs.includes(docId) ? pane.tabs : [...pane.tabs, docId];
  return withPane(state, { ...pane, tabs, activeTab: docId });
}

export function focusTab(state: WorkspaceState, docId: DocId): WorkspaceState {
  const pane = state.panes[state.focusedPaneId];
  if (!pane.tabs.includes(docId)) return state;
  return withPane(state, { ...pane, activeTab: docId });
}

/** Close a tab in every pane holding it. Focus moves to the neighbour. */
export function closeTab(state: WorkspaceState, docId: DocId): WorkspaceState {
  let next = state;
  for (const paneId of state.paneOrder) {
    const pane = next.panes[paneId];
    const at = pane.tabs.indexOf(docId);
    if (at === -1) continue;
    const tabs = pane.tabs.filter((id) => id !== docId);
    const activeTab =
      pane.activeTab === docId
        ? (tabs[at] ?? tabs[at - 1] ?? null)
        : pane.activeTab;
    next = withPane(next, { ...pane, tabs, activeTab });
  }
  return next;
}

export function splitPane(
  state: WorkspaceState,
  orientation: "vertical" | "horizontal",
): WorkspaceState {
  const id: PaneId = `pane-${state.paneOrder.length}`;
  const pane: Pane = {
    id,
    tabs: [],
    activeTab: null,
    orientation,
    view: "document",
  };
  return {
    ...state,
    panes: { ...state.panes, [id]: pane },
    paneOrder: [...state.paneOrder, id],
    focusedPaneId: id,
  };
}

/** Switch a pane's view mode. Unknown pane ids leave the workspace untouched. */
export function setPaneView(
  state: WorkspaceState,
  paneId: PaneId,
  view: PaneView,
): WorkspaceState {
  const pane = state.panes[paneId];
  if (!pane) return state;
  return withPane(state, { ...pane, view });
}

export function toggleContextPanel(state: WorkspaceState): WorkspaceState {
  return { ...state, contextPanelCollapsed: !state.contextPanelCollapsed };
}

export function serializeWorkspace(state: WorkspaceState): string {
  return JSON.stringify(state);
}

/** Restore a persisted workspace. Anything unreadable yields a fresh one. */
export function deserializeWorkspace(raw: string | null): WorkspaceState {
  if (!raw) return createWorkspaceState();
  try {
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed?.panes?.[parsed.focusedPaneId]) {
      return createWorkspaceState();
    }
    return parsed;
  } catch {
    return createWorkspaceState();
  }
}
