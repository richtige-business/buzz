import { AlertCircle, ChevronRight, FileText, Folder } from "lucide-react";
import { memo } from "react";

import { cn } from "@/shared/lib/cn";
import type { TreeRow } from "../store/treeStore";

export type ExplorerRowProps = {
  row: TreeRow;
  expanded: boolean;
  active: boolean;
  onToggle: (folderId: number) => void;
  onOpen: (docId: number) => void;
};

/** Brain, sub-brain, plain folder, document — four looks, one row. */
function icon(kind: TreeRow["entry"]["kind"]) {
  if (kind === "brain") {
    return <span aria-hidden className="size-2 rounded-full bg-primary" />;
  }
  if (kind === "sub_brain") {
    return (
      <span aria-hidden className="size-2 rounded-full border border-primary" />
    );
  }
  if (kind === "folder") {
    return <Folder aria-hidden className="size-3.5 text-muted-foreground" />;
  }
  return <FileText aria-hidden className="size-3.5 text-muted-foreground" />;
}

/**
 * Memoized so a virtualizer scroll re-renders only rows entering the window.
 * Every prop is a primitive or a stable callback — see the React.memo note in
 * AGENTS.md § Common Gotchas.
 */
export const ExplorerRow = memo(function ExplorerRow({
  row,
  expanded,
  active,
  onToggle,
  onOpen,
}: ExplorerRowProps) {
  const { entry, depth } = row;
  const isFolder = entry.kind !== "document";

  return (
    <button
      type="button"
      data-testid={`cortex-row-${entry.id}`}
      onClick={() => (isFolder ? onToggle(entry.id) : onOpen(entry.id))}
      // Indentation is the only place depth is used; there is no path anywhere.
      style={{ paddingInlineStart: `${0.5 + depth * 0.75}rem` }}
      className={cn(
        "flex w-full items-center gap-2 rounded-md py-1 pe-2 text-start text-sm",
        "hover:bg-accent/60 focus-visible:bg-accent/60 focus-visible:outline-none",
        active && "bg-accent text-accent-foreground",
      )}
    >
      {isFolder ? (
        <ChevronRight
          aria-hidden
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground transition-transform",
            expanded && "rotate-90",
          )}
        />
      ) : (
        <span aria-hidden className="size-3.5 shrink-0" />
      )}
      <span className="shrink-0">{icon(entry.kind)}</span>
      <span className="truncate">{entry.title}</span>
      {entry.hasError ? (
        <AlertCircle
          aria-label="This document has a parse error"
          className="size-3 shrink-0 text-destructive"
        />
      ) : null}
      {isFolder && entry.childCount > 0 ? (
        <span className="ms-auto shrink-0 text-2xs text-muted-foreground">
          {entry.childCount}
        </span>
      ) : null}
    </button>
  );
});
