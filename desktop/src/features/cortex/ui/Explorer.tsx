import { useCallback, useMemo } from "react";

import { VirtualizedList } from "@/shared/ui/VirtualizedList";
import { type TreeState, visibleRows } from "../store/treeStore";
import { ExplorerRow } from "./ExplorerRow";

export type ExplorerProps = {
  tree: TreeState;
  activeDocId: number | null;
  onExpand: (folderId: number) => void;
  onCollapse: (folderId: number) => void;
  onOpen: (docId: number) => void;
};

/**
 * The Cortex tree. Only expanded subtrees are flattened, and only the visible
 * window of that flat list is in the DOM — at 622 documents that is ~40 nodes.
 */
export function Explorer({
  tree,
  activeDocId,
  onExpand,
  onCollapse,
  onOpen,
}: ExplorerProps) {
  const rows = useMemo(() => visibleRows(tree), [tree]);

  // Must be stable: an inline arrow would defeat ExplorerRow's React.memo and
  // re-render every visible row on each scroll tick (AGENTS.md § Gotchas #7).
  const toggle = useCallback(
    (folderId: number) =>
      tree.expanded.has(folderId) ? onCollapse(folderId) : onExpand(folderId),
    [tree.expanded, onCollapse, onExpand],
  );

  if (rows.length === 0) {
    return (
      <p className="px-3 py-2 text-muted-foreground text-xs">
        Nothing indexed yet.
      </p>
    );
  }

  return (
    <nav aria-label="Cortex" className="h-full overflow-hidden px-1 py-2">
      <VirtualizedList
        items={rows}
        getItemKey={(row) => `${row.entry.kind}-${row.entry.id}`}
        estimateSize={28}
        className="h-full"
        renderItem={(row) => (
          <ExplorerRow
            row={row}
            expanded={tree.expanded.has(row.entry.id)}
            active={
              row.entry.kind === "document" && row.entry.id === activeDocId
            }
            onToggle={toggle}
            onOpen={onOpen}
          />
        )}
      />
    </nav>
  );
}
