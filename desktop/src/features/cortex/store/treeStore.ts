import type { FolderId, TreeEntry } from "../ipc/types";

/** A flattened, renderable row. Depth drives indentation, nothing else. */
export type TreeRow = {
  entry: TreeEntry;
  depth: number;
  parentId: FolderId | null;
};

export type TreeState = {
  /** Children per folder id; the vault root is keyed `null`. */
  childrenByFolder: ReadonlyMap<FolderId | null, readonly TreeEntry[]>;
  expanded: ReadonlySet<FolderId>;
  /** Folders whose children are stale and must be refetched. */
  pendingFolders: readonly FolderId[];
};

export function createTreeState(): TreeState {
  return {
    childrenByFolder: new Map(),
    expanded: new Set(),
    pendingFolders: [],
  };
}

export function setChildren(
  state: TreeState,
  folderId: FolderId | null,
  entries: readonly TreeEntry[],
): TreeState {
  const childrenByFolder = new Map(state.childrenByFolder);
  childrenByFolder.set(folderId, entries);
  return {
    ...state,
    childrenByFolder,
    pendingFolders: state.pendingFolders.filter((id) => id !== folderId),
  };
}

export function expandFolder(state: TreeState, folderId: FolderId): TreeState {
  if (state.expanded.has(folderId)) return state;
  const expanded = new Set(state.expanded);
  expanded.add(folderId);
  return { ...state, expanded };
}

export function collapseFolder(
  state: TreeState,
  folderId: FolderId,
): TreeState {
  if (!state.expanded.has(folderId)) return state;
  const expanded = new Set(state.expanded);
  expanded.delete(folderId);
  // Children are kept: re-expanding must not cost a round trip.
  return { ...state, expanded };
}

/** Mark folders stale. Their rows stay visible until the refetch lands. */
export function invalidateFolders(
  state: TreeState,
  folderIds: readonly FolderId[],
): TreeState {
  const pending = new Set(state.pendingFolders);
  for (const id of folderIds) {
    if (state.childrenByFolder.has(id)) pending.add(id);
  }
  if (pending.size === state.pendingFolders.length) return state;
  return { ...state, pendingFolders: [...pending] };
}

/** Which folder owns a document, or null if it is not in a loaded slice. */
export function folderOfDoc(state: TreeState, docId: number): FolderId | null {
  for (const [folderId, entries] of state.childrenByFolder) {
    if (entries.some((e) => e.kind === "document" && e.id === docId)) {
      return folderId;
    }
  }
  return null;
}

/**
 * Flatten to exactly the rows the explorer draws. Collapsed subtrees cost
 * nothing — this is what keeps the DOM at ~40 nodes regardless of vault size.
 */
export function visibleRows(state: TreeState): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (folderId: FolderId | null, depth: number) => {
    for (const entry of state.childrenByFolder.get(folderId) ?? []) {
      rows.push({ entry, depth, parentId: folderId });
      const isFolder = entry.kind !== "document";
      if (isFolder && state.expanded.has(entry.id)) {
        walk(entry.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return rows;
}
